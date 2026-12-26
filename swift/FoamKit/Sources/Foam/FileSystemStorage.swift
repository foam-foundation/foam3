/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import Synchronization

/// The folder on the phone for what belongs to one person: the journals of the
/// DAOs and the cached answers (foam3's foam.core.fs.FileSystemStorage). Rows
/// can be confidential, so the files are locked with the phone, are not in a
/// backup, and go when the person signs out (`clear`).
public final class FileSystemStorage: Sendable {
  public let folder: URL
  private let isCleared = Mutex(false)

  /// The person signed out, and what belongs to them is deleted.
  struct Cleared: Error {}

  public init(
    folder: URL = .applicationSupportDirectory.appending(path: "foam")
  ) { self.folder = folder }

  /// Deletes everything, for good: what is still written for the person who
  /// signed out is not kept. The next person has a storage of their own, which
  /// can be in the same folder.
  public func clear() {
    isCleared.withLock { isCleared in
      isCleared = true
      try? FileManager.default.removeItem(at: folder)
    }
  }

  /// nil when there is no such file. A file that cannot be read now, because
  /// the phone is locked, is an error.
  func read(_ name: String) throws -> Data? {
    try unlessCleared {
      do { return try Data(contentsOf: file(name)) } catch let error
        as CocoaError where error.code == .fileReadNoSuchFile
      {
        return nil
      }
    }
  }

  /// Writes the whole file in one step: it has the old content or the new one,
  /// and never a part.
  func write(_ data: Data, to name: String) throws {
    try unlessCleared { try put(data, in: file(name)) }
  }

  func append(_ data: Data, to name: String) throws {
    try unlessCleared {
      let file = file(name)
      guard FileManager.default.fileExists(atPath: file.path) else {
        return try put(data, in: file)
      }
      let end = try FileHandle(forWritingTo: file)
      defer { try? end.close() }
      try end.seekToEnd()
      try end.write(contentsOf: data)
    }
  }

  func remove(_ name: String) {
    try? FileManager.default.removeItem(at: file(name))
  }

  func check() throws { try unlessCleared {} }

  func file(_ name: String) -> URL { folder.appending(path: name) }

  private func unlessCleared<Answer>(_ work: () throws -> Answer) throws
    -> Answer
  {
    try isCleared.withLock { isCleared in
      if isCleared { throw Cleared() }
      return try work()
    }
  }

  private func put(_ data: Data, in file: URL) throws {
    try FileManager.default.createDirectory(
      at: file.deletingLastPathComponent(),
      withIntermediateDirectories: true
    )
    #if os(iOS)
      try data.write(
        to: file,
        options: [.atomic, .completeFileProtectionUnlessOpen]
      )
    #else
      try data.write(to: file, options: .atomic)
    #endif
    var written = file, values = URLResourceValues()
    values.isExcludedFromBackup = true
    try written.setResourceValues(values)
  }
}
