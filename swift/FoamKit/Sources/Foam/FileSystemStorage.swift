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
  private let state = Mutex(State())

  /// A person on a server. Two servers can have a user 7 each.
  struct Owner: Hashable {
    let userId: Int
    let address: URL?

    /// The same for each way to write the address of a server.
    var name: String {
      guard let address, let host = address.host()?.lowercased() else {
        return String(userId)
      }
      let port = address.port.flatMap { [80, 443].contains($0) ? nil : $0 }
      let parts =
        [host] + (port.map { [String($0)] } ?? [])
        + address.path().split(separator: "/").map(String.init)
      let server = parts.joined(separator: "-")
      return "\(userId)@" + server.replacing(/[^\w.-]/, with: "_")
    }
  }

  private struct State {
    var isCleared = false
    var owner: Owner?
    /// What the folder has from an earlier time is of this owner.
    var isSettled = false
  }

  /// Whose files are in each folder in this run of the app.
  private static let owners = Mutex<[String: Owner]>([:])
  private static let ownerFile = ".owner"

  /// The person signed out, and what belongs to them is deleted.
  struct Cleared: Error {}

  public init(
    folder: URL = .applicationSupportDirectory.appending(path: "foam")
  ) { self.folder = folder }

  /// Deletes everything, for good: what is still written for the person who
  /// signed out is not kept. The next person has a storage of their own, which
  /// can be in the same folder.
  public func clear() {
    state.withLock { state in
      state.isCleared = true
      try? FileManager.default.removeItem(at: folder)
    }
  }

  /// The files are of this person from here on. Those of somebody else are
  /// deleted before the first read, and an older storage in the same folder
  /// neither reads nor writes any more.
  func belong(to owner: Owner) {
    Self.owners.withLock { $0[path] = owner }
    state.withLock { state in
      if state.owner != owner { state.isSettled = false }
      state.owner = owner
    }
  }

  private var path: String { folder.standardizedFileURL.path }

  private func settle(_ owner: Owner) throws {
    let file = folder.appending(path: Self.ownerFile),
      name = Data(owner.name.utf8)
    do { if try Data(contentsOf: file) == name { return } } catch let error
      as CocoaError where error.code == .fileReadNoSuchFile
    {}
    if FileManager.default.fileExists(atPath: folder.path) {
      try FileManager.default.removeItem(at: folder)
    }
    try put(name, in: file)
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
    try state.withLock { state in
      if state.isCleared { throw Cleared() }
      if let owner = state.owner {
        guard Self.owners.withLock({ $0[path] }) == owner else {
          throw Cleared()
        }
        if !state.isSettled { try settle(owner) }
        state.isSettled = true
      }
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
