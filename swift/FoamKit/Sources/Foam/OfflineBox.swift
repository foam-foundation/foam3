/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import CryptoKit
import Foundation
import Synchronization

/// The last answer of each read, in one file for each call. Rows can be
/// confidential, so the files are locked with the phone, are not in a backup,
/// and go when the person signs out (`clear`).
public struct AnswerCache: Sendable {
  let folder: URL
  private let gate = Gate()

  /// Shut for good when the person signed out.
  private final class Gate: Sendable { let isShut = Mutex(false) }

  public init(folder: URL) { self.folder = folder }

  public func answer(to message: RPCMessage) -> JSON? {
    (try? Data(contentsOf: file(message))).flatMap { try? JSON(parsing: $0) }
  }

  public func keep(_ answer: JSON, to message: RPCMessage) {
    write(answer.data, to: file(message))
  }

  func forget(_ message: RPCMessage) {
    try? FileManager.default.removeItem(at: file(message))
  }

  private func write(_ data: Data, to file: URL) {
    gate.isShut.withLock { isShut in if !isShut { put(data, to: file) } }
  }

  private func put(_ data: Data, to file: URL) {
    try? FileManager.default.createDirectory(
      at: folder,
      withIntermediateDirectories: true
    )
    #if os(iOS)
      try? data.write(
        to: file,
        options: [.atomic, .completeFileProtectionUnlessOpen]
      )
    #else
      try? data.write(to: file, options: .atomic)
    #endif
    var written = file, values = URLResourceValues()
    values.isExcludedFromBackup = true
    try? written.setResourceValues(values)
  }

  /// Deletes everything. An answer that still comes in for the person who
  /// signed out is not cached.
  public func clear() {
    gate.isShut.withLock { isShut in
      isShut = true
      try? FileManager.default.removeItem(at: folder)
    }
  }

  /// Deletes the answers that are older than a date, so that the cache does not
  /// grow for ever.
  public func drop(before date: Date) {
    let files = try? FileManager.default.contentsOfDirectory(
      at: folder,
      includingPropertiesForKeys: [.contentModificationDateKey]
    )
    for file in files ?? [] {
      guard
        let used = try? file.resourceValues(forKeys: [
          .contentModificationDateKey
        ]).contentModificationDate, used < date
      else { continue }
      try? FileManager.default.removeItem(at: file)
    }
  }

  private func file(_ message: RPCMessage) -> URL {
    let call: JSON = .array(
      [.string(message.service), .string(message.name)] + message.args
    )
    return folder.appending(path: call.fingerprint)
  }

  fileprivate static func hash(_ data: Data) -> String {
    SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
  }
}

extension JSON {
  /// A short text that is the same for the same value, also tomorrow and on
  /// another device.
  public var fingerprint: String { AnswerCache.hash(data) }
}

/// Puts the answer of each read in the cache. It covers every DAO and every
/// service at once.
public struct CachingBox: Box {
  let delegate: any Box
  let cache: AnswerCache
  /// Called after each message to the server, with true when the server could
  /// be reached.
  let onReach: @Sendable (Bool) -> Void

  public init(
    _ delegate: any Box,
    cache: AnswerCache,
    onReach: @escaping @Sendable (Bool) -> Void = { _ in }
  ) {
    self.delegate = delegate
    self.cache = cache
    self.onReach = onReach
  }

  public func send(_ message: RPCMessage) async throws -> JSON {
    do {
      let answer = try await delegate.send(message)
      onReach(true)
      if message.isRead { cache.keep(answer, to: message) }
      return answer
    } catch let error as URLError {
      onReach(false)
      throw error
    }
  }
}

/// Answers only from the cache: for the first moment of a screen, before the
/// server has answered.
public struct CacheOnlyBox: Box {
  let cache: AnswerCache

  public init(cache: AnswerCache) { self.cache = cache }

  public func send(_ message: RPCMessage) async throws -> JSON {
    guard message.isRead, let answer = cache.answer(to: message) else {
      throw URLError(.resourceUnavailable)
    }
    return answer
  }
}

/// Gives the cached answer when the server gives none: there is no connection,
/// or the server forgot the session. It is the outermost box: a box around it
/// would hide `live`, and a save would then start from a cached row.
public struct OfflineBox: Box {
  let delegate: any Box
  let cached: CacheOnlyBox
  public var live: any Box { delegate }

  public init(_ delegate: any Box, cache: AnswerCache) {
    self.delegate = delegate
    cached = CacheOnlyBox(cache: cache)
  }

  public func send(_ message: RPCMessage) async throws -> JSON {
    do { return try await delegate.send(message) } catch
      where error is URLError
      || (error as? RemoteException)?.name == "AuthenticationException"
    {
      guard let answer = try? await cached.send(message) else { throw error }
      return answer
    }
  }
}

/// Returns each cached answer once more, then deletes it. To remove a row from
/// the device, read it through this box.
public struct EvictingBox: Box {
  let cached: CacheOnlyBox

  public init(cache: AnswerCache) { cached = CacheOnlyBox(cache: cache) }

  public func send(_ message: RPCMessage) async throws -> JSON {
    let answer = try await cached.send(message)
    cached.cache.forget(message)
    return answer
  }
}
