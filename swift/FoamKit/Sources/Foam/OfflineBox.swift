/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import CryptoKit
import Foundation
import Synchronization

/// The last answer of each read, in one file for each call. The files are in
/// the storage of the person, and go with it when they sign out.
public struct AnswerCache: Sendable {
  let storage: FileSystemStorage
  private let gate = Gate()

  private final class Gate: Sendable { let state = Mutex(State()) }

  private struct State {
    /// How many writes there were, and at which of them a file was last
    /// written for a change of its row.
    var writes = 0
    var changed: [String: Int] = [:]
    /// At which of the writes the rows of a service were last forgotten.
    var forgotten: [String: Int] = [:]
  }

  /// Where the writes are, to take along with a read that is sent now.
  var mark: Int { gate.state.withLock { $0.writes } }

  /// - storage: the one of the context, so that `clear` deletes all copies
  ///   of the person at once.
  public init(storage: FileSystemStorage) { self.storage = storage }
  public init(folder: URL) { storage = FileSystemStorage(folder: folder) }

  public func answer(to message: RPCMessage) -> JSON? {
    (try? storage.read(file(message))).flatMap { try? JSON(parsing: $0) }
  }

  public func keep(_ answer: JSON, to message: RPCMessage) {
    try? storage.write(answer.data, to: file(message))
  }

  /// Keeps the answer of a read, unless its row was changed after the read was
  /// sent: the answer can be older than the change.
  func keep(_ answer: JSON, to message: RPCMessage, sentAt mark: Int) {
    let file = file(message)
    gate.state.withLock { state in
      let isForgotten =
        message.name == "find_"
        && state.forgotten[message.service] ?? 0 > mark
      if state.changed[file] ?? 0 <= mark, !isForgotten {
        try? storage.write(answer.data, to: file)
      }
    }
  }

  /// A write that the server accepted: what `find_` of this row answers now.
  /// With no `row` the kept answer is deleted.
  func changed(_ find: RPCMessage, row: JSON?) {
    let file = file(find)
    gate.state.withLock { state in
      state.writes += 1
      state.changed[file] = state.writes
      if let row {
        try? storage.write(row.data, to: file)
      } else {
        storage.remove(file)
      }
    }
  }

  /// Deletes what `find_` of each row of a DAO answered.
  func forgetRows(of service: String) {
    gate.state.withLock { state in
      state.writes += 1
      state.forgotten[service] = state.writes
      let files = try? FileManager.default.contentsOfDirectory(
        at: storage.file(Self.folder),
        includingPropertiesForKeys: nil
      )
      for file in files ?? []
      where file.lastPathComponent.hasPrefix(Self.rows(of: service)) {
        try? FileManager.default.removeItem(at: file)
      }
    }
  }

  func forget(_ message: RPCMessage) { storage.remove(file(message)) }

  /// Deletes everything in the storage. An answer that still comes in for the
  /// person who signed out is not cached.
  public func clear() { storage.clear() }

  /// Deletes the answers that are older than a date, so that the cache does not
  /// grow for ever.
  public func drop(before date: Date) {
    let files = try? FileManager.default.contentsOfDirectory(
      at: storage.file(Self.folder),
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

  /// A folder of its own: the journals beside it are not dropped when they are
  /// old.
  private static let folder = "answers"

  private func file(_ message: RPCMessage) -> String {
    // a row is found by its number also as a text, as a screen does
    let args = message.args.map { arg in
      if message.name == "find_", case .int = arg {
        JSON.string(arg.text)
      } else {
        arg
      }
    }
    let call: JSON = .array(
      [.string(message.service), .string(message.name)] + args
    )
    let isRow = message.name == "find_"
    return Self.folder + "/" + (isRow ? Self.rows(of: message.service) : "")
      + call.fingerprint
  }

  /// How the names of the files with the rows of a DAO start.
  private static func rows(of service: String) -> String {
    JSON.string(service).fingerprint.prefix(16) + "-"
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
  public var userId: Int? { delegate.userId }
  public var address: URL? { delegate.address }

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
    let mark = cache.mark
    do {
      let answer = try await delegate.send(message)
      onReach(true)
      if message.isRead {
        cache.keep(answer, to: message, sentAt: mark)
      } else {
        keepChange(message, answer)
      }
      return answer
    } catch let error as URLError {
      onReach(false)
      throw error
    }
  }
}

extension CachingBox {
  public func listen(
    to service: String
  ) -> AsyncThrowingStream<DAOEvent, any Error> {
    delegate.listen(to: service)
  }

  /// The kept `find_` of a row that was saved or removed would show it as it
  /// was before, so it gets the new row, or null for a removed one.
  private func keepChange(_ message: RPCMessage, _ answer: JSON) {
    // nobody knows which rows are left
    if message.name == "removeAll_" { cache.forgetRows(of: message.service) }
    guard ["put_", "remove_"].contains(message.name),
      let sent = message.args.first
    else { return }
    let isRemoved = message.name == "remove_"
    let id = isRemoved || answer["id"].isNull ? sent["id"] : answer["id"]
    guard !id.isNull else { return }
    let find = RPCMessage(
      service: message.service,
      name: "find_",
      args: [id],
      isRead: true
    )
    // a DAO may answer a put_ with nothing: then nobody knows the row
    cache.changed(
      find,
      row: isRemoved ? .null : answer["id"].isNull ? nil : answer
    )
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
  public var userId: Int? { delegate.userId }
  public var address: URL? { delegate.address }

  public init(_ delegate: any Box, cache: AnswerCache) {
    self.delegate = delegate
    cached = CacheOnlyBox(cache: cache)
  }

  public func listen(
    to service: String
  ) -> AsyncThrowingStream<DAOEvent, any Error> {
    delegate.listen(to: service)
  }

  /// Nobody knows what the server would say, so an older answer is the best
  /// there is. A server that refuses is something else.
  static func isNoAnswer(_ error: any Error) -> Bool {
    error is URLError || error is NotAFoamServer
      || (error as? RemoteException)?.name == "AuthenticationException"
  }

  public func send(_ message: RPCMessage) async throws -> JSON {
    do { return try await delegate.send(message) } catch
      where Self.isNoAnswer(error)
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
