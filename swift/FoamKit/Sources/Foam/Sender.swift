/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import OSLog
import Synchronization

/// Sends the waiting changes of one person, one after the other. It runs after
/// a save, when the app opens, when the connection is back, and after a time
/// that grows with each failure (foam3's StoreAndForwardDAO does the last one,
/// for each DAO by itself). iOS promises no time to an app that is not open,
/// so nothing is sent then.
final class Sender: Sendable {
  let list: UnsentList
  let userId: Int
  private let box: any Box
  private let storage: FileSystemStorage
  private let state = Mutex(State())

  private struct State {
    /// The DAOs that can send, by daoKey.
    var forwarders: [String: any Forwarder] = [:]
    /// The saves that wait for the answer to a change, by the id of the change.
    /// Each has the number of its edit, once that is written down.
    var saves: [String: [UUID: Int]] = [:]
    /// The changes that a person may be discarding at this moment.
    var discarding: Set<String> = []
    /// A round left out a change that somebody waited for.
    var hasSkipped = false
    /// The server said that the session is that of the person.
    var isConfirmed = false
    /// It answers with the error that ended it early.
    var round: Task<(any Error)?, Never>?
    var retry: Task<Void, Never>?
    /// How many rounds in a row ended with something left to send.
    var failures = 0
    var pause: Duration = .seconds(5)
  }

  /// The most errors of the server for one change before a person has to look
  /// at it.
  static let tries = 5

  init(box: any Box, userId: Int, storage: FileSystemStorage) {
    (self.box, self.userId, self.storage) = (box, userId, storage)
    let owner = FileSystemStorage.Owner(userId: userId, address: box.address)
    list = UnsentList.of(storage.unsentChanges(of: owner))
  }

  deinit { state.withLock { $0.retry?.cancel() } }

  /// The time before the first try after a failure.
  var pause: Duration {
    get { state.withLock { $0.pause } }
    set { state.withLock { $0.pause = newValue } }
  }

  func register(_ forwarder: any Forwarder, _ daoKey: String) {
    state.withLock { $0.forwarders[daoKey] = forwarder }
  }

  func forwarder(_ daoKey: String) -> (any Forwarder)? {
    state.withLock { $0.forwarders[daoKey] }
  }

  /// A session that the server forgot gets answers too: those of its anonymous
  /// user, who sees other rows. So the server is asked once whose session it
  /// is, and again when an answer is doubtful.
  func confirm(again: Bool = false) async throws {
    // this person signed out, or another one signed in
    try storage.check()
    if !again, state.withLock({ $0.isConfirmed }) { return }
    let subject = try await box.live.send(
      RPCMessage(
        service: "auth",
        name: "getCurrentSubject",
        args: [],
        isRead: true
      )
    )
    guard Int(json: subject["user"]["id"]) == userId else {
      throw RemoteException(
        id: "foam.core.auth.AuthenticationException",
        message: ""
      )
    }
    state.withLock { $0.isConfirmed = true }
  }

  /// Sends one change, when it is its turn. The caller can stop waiting, and
  /// the change still goes out.
  func forward(_ id: String, _ forwarder: any Forwarder) async -> Forwarded {
    let work = Task {
      await list.turn {
        if (try? await self.isHeld(id)) == true { return Forwarded.waits(nil) }
        // it was discarded after a round had chosen this one
        if (try? await list.rows.find(id))?.waitsFor == .DISCARDED_ROW {
          return .asks
        }
        return await forwarder.forward(id, by: self)
      }
    }
    let answer = await work.value
    if case .waits(_?) = answer { state.withLock { $0.isConfirmed = false } }
    return answer
  }

  /// While a save waits for the answer to a change, the rounds leave that
  /// change to it: only the save knows what to do when the server refuses.
  nonisolated(nonsending) func awaiting<Answer>(
    _ id: String,
    _ work: nonisolated(nonsending) (UUID) async throws -> Answer
  ) async rethrows -> Answer {
    let save = UUID()
    state.withLock { $0.saves[id, default: [:]][save] = .max }
    defer {
      let hasSkipped = state.withLock { state in
        state.saves[id]?[save] = nil
        if state.saves[id]?.isEmpty == true { state.saves[id] = nil }
        defer { state.hasSkipped = false }
        return state.hasSkipped
      }
      if hasSkipped { Task { await sendAll() } }
    }
    return try await work(save)
  }

  func isWritten(_ change: UnsentChange, by save: UUID) {
    state.withLock { $0.saves[change.id]?[save] = change.edits }
  }

  /// Whether a newer edit of the row still waits for its own answer.
  func hasNewerSave(than change: UnsentChange) -> Bool {
    state.withLock { state in
      state.saves[change.id]?.values.contains { $0 > change.edits } ?? false
    }
  }

  private func isAwaited(_ id: String) -> Bool {
    state.withLock { state in
      guard state.saves[id] != nil else { return false }
      state.hasSkipped = true
      return true
    }
  }

  /// Sends one change for which nobody waits. It answers with the error when
  /// the server gave no answer.
  func send(_ change: UnsentChange, _ forwarder: any Forwarder) async
    -> (any Error)?
  {
    switch await forward(change.id, forwarder) {
    case .waits(let error): return error
    case .refused(let error, let edits):
      await isRefused(change.id, edits, error)
    case .saved, .removed, .asks: break
    }
    return nil
  }

  /// Sends a change that a person decided about, and then those that waited for
  /// it.
  func sendDecided(_ change: UnsentChange, _ forwarder: any Forwarder) async {
    if let error = await send(change, forwarder) {
      await retry(after: error)
    } else {
      Task { await sendAll() }
    }
  }

  /// Sends everything that can go out, and answers with the error when the
  /// server gave no answer. Two callers at once share one round.
  @discardableResult
  func sendAll() async -> (any Error)? {
    let (round, isShared) = state.withLock { state in
      if let round = state.round { return (round, true) }
      state.retry?.cancel()
      let round = Task { await self.round() }
      state.round = round
      return (round, false)
    }
    // the other round can have failed before this caller had a connection
    let end = await round.value
    return end != nil && isShared ? await sendAll() : end
  }

  private func round() async -> (any Error)? {
    var tried: Set<String> = [], end: (any Error)?
    while end == nil, let ready = await ready(besides: tried) {
      for (change, forwarder) in ready where end == nil {
        // the ones before it can have changed what it waits for
        if (try? await isHeld(change.id)) == true { continue }
        if isAwaited(change.id) { continue }
        tried.insert(change.id)
        end = await send(change, forwarder)
      }
      // a row that waited for one of these can go out in the next turn
    }
    if let end { log.info("the round ended: \(end)") }
    state.withLock { $0.round = nil }
    await retry(after: end)
    return end
  }

  /// Only an error of the server that can be over the next time is worth
  /// another try.
  private func isRefused(_ id: String, _ edits: Int, _ error: any Error) async {
    try? await list.update(id) { change in
      // the server did not see a newer edit
      guard change?.edits == edits else { return }
      change?.isRefused(error, tries: Self.isTemporary(error) ? Self.tries : 1)
    }
  }

  private static func isTemporary(_ error: any Error) -> Bool {
    guard let error = error as? RemoteException else { return false }
    return error.name == "InternalException" || error.id.hasPrefix("java.")
  }

  /// Tries again after a time, when something is left that can go out. When
  /// the session ended, only the person can change that.
  func retry(after error: (any Error)?) async {
    var isLeft = error != nil
    if !isLeft { isLeft = await ready(besides: []) != nil }
    state.withLock { state in
      state.retry?.cancel()
      let isSignedOut =
        error is RemoteException || error is FileSystemStorage.Cleared
      guard isLeft, !isSignedOut else {
        return state.failures = 0
      }
      let time = min(
        state.pause * (1 << min(state.failures, 10)),
        .seconds(300)
      )
      state.failures += 1
      state.retry = Task { [weak self] in
        guard (try? await Task.sleep(for: time)) != nil else { return }
        await self?.sendAll()
      }
    }
  }

  /// The person is back, or the connection: the waiting time starts again.
  func resume() async -> (any Error)? {
    state.withLock { $0.failures = 0 }
    return await sendAll()
  }

  /// The changes that can go out, in their order, or nil when there are none.
  private func ready(besides tried: Set<String>) async -> [(
    UnsentChange, any Forwarder
  )]? {
    guard let all = try? await list.changes() else { return nil }
    var ready: [(UnsentChange, any Forwarder)] = []
    for change in all
    where !tried.contains(change.id) && !isAwaited(change.id) {
      guard let forwarder = forwarder(change.daoKey) else {
        await hasNoDAO(change)
        continue
      }
      let isReady =
        change.waitsFor == .CONNECTION
        || change.waitsFor == .ANOTHER_VERSION && forwarder.canRead(change)
      if isReady, !isHeld(change, in: all) { ready.append((change, forwarder)) }
    }
    return ready.isEmpty ? nil : ready
  }

  /// The app has no such DAO any more, or not with `saf`. Then nobody can
  /// answer a question about two rows either.
  private func hasNoDAO(_ change: UnsentChange) async {
    guard change.waitsFor == .CONNECTION || change.waitsFor.isChoice else {
      return
    }
    try? await list.update(change.id) { $0?.isOfAnotherVersion() }
  }

  private func isHeld(_ id: String) async throws -> Bool {
    guard let change = try await list.rows.find(id) else { return false }
    return isHeld(change, in: try await list.changes())
  }

  /// Does what may discard a new row, and answers whether it did. A row that
  /// points at the new one would reach the server with a reference to nothing,
  /// so it is held until a person has to decide about that one too.
  @discardableResult
  nonisolated(nonsending) func discarding(
    _ id: String,
    _ work: nonisolated(nonsending) () async throws -> Bool
  ) async throws -> Bool {
    state.withLock { _ = $0.discarding.insert(id) }
    defer { state.withLock { _ = $0.discarding.remove(id) } }
    guard try await work() else { return false }
    try await isDiscarded(id)
    return true
  }

  private func isDiscarded(_ id: String) async throws {
    for change in try await list.changes()
    where references(of: change).contains(id) {
      try await list.update(change.id) { $0?.hasNoTarget() }
    }
  }

  private func references(of change: UnsentChange) -> [String] {
    forwarder(change.daoKey)?.references(of: change) ?? []
  }

  /// A row goes out after the new rows that it points at. When they point at
  /// each other, none of them waits.
  private func isHeld(_ change: UnsentChange, in all: [UnsentChange]) -> Bool {
    let discarding = state.withLock { $0.discarding }
    if references(of: change).contains(where: discarding.contains) {
      return true
    }
    let new = Dictionary(
      all.filter { $0.isNew && !$0.isRemoval }.map { ($0.id, $0) }
    ) { first, _ in first }
    let targets = { (change: UnsentChange) in
      self.references(of: change).compactMap { new[$0] }
    }
    return targets(change).contains { target in
      var seen: Set<String> = [], open = [target]
      while let next = open.popLast() {
        if next.id == change.id { return false }
        if seen.insert(next.id).inserted { open += targets(next) }
      }
      return true
    }
  }
}

extension UnsentChange {
  /// Both changed the same: the person's own values stand. A value that came
  /// to the server after the one that they were shown is asked about again.
  public func keepMine(_ x: Context) async throws {
    guard let sender = x.sender, waitsFor.isForPerson else { return }
    try await sender.forwarder(daoKey)?.keepMine(self, by: sender)
  }

  /// Both changed the same: what the server has stands. The other changes of
  /// the row still go out. Without a row of theirs it does nothing.
  public func takeTheirs(_ x: Context) async throws {
    guard let sender = x.sender, waitsFor.isChoice else { return }
    try await sender.forwarder(daoKey)?.takeTheirs(self, by: sender)
  }

  /// Sends a change again that the server refused.
  public func sendAgain(_ x: Context) async throws {
    guard let sender = x.sender, let forwarder = sender.forwarder(daoKey),
      let left = try await sender.list.replace(self, { $0?.isDecided() })?.first
    else { return }
    await sender.sendDecided(left, forwarder)
  }

  /// Deletes the change. The row is then again as the server has it.
  public func giveUp(_ x: Context) async throws {
    guard let sender = x.sender else { return }
    guard let forwarder = sender.forwarder(daoKey) else {
      _ = try await sender.list.replace(self) { $0 = nil }
      return
    }
    try await forwarder.giveUp(self, by: sender)
  }
}

/// What became of a change that was sent.
enum Forwarded: Sendable {
  /// The row as the server answered it.
  case saved(JSON)
  case removed
  /// It waits, with the error when the server gave no answer.
  case waits((any Error)?)
  /// It waits for a person.
  case asks
  /// The server said no to the change with this many edits.
  case refused(any Error, edits: Int)
}

/// A DAO that can send its waiting changes. The type of its rows is hidden, so
/// that one sender works for all of them.
protocol Forwarder: Sendable {
  func forward(_ id: String, by sender: Sender) async -> Forwarded
  /// The ids of the changes that would be of the rows that this row points at.
  func references(of change: UnsentChange) -> [String]
  func canRead(_ change: UnsentChange) -> Bool
  func keepMine(_ change: UnsentChange, by sender: Sender) async throws
  func takeTheirs(_ change: UnsentChange, by sender: Sender) async throws
  func giveUp(_ change: UnsentChange, by sender: Sender) async throws
}

private let log = Logger(subsystem: "foam", category: "saf")
