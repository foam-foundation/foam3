/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import OSLog

/// A write that cannot be sent waits on the phone, and is sent later (foam3's
/// foam.dao.StoreAndForwardDAO). foam3's keeps the calls in memory and repeats
/// them. This one keeps them in a file, so a change is still there when the
/// app ended, and it sends only what the person changed: the row of the server
/// is read, the changed values go on it, and that is saved.
///
/// All DAOs of a person share one list, `x.unsent`. `EasyDAO(saf: true)` puts
/// this DAO in its place: outside the client of the server, and inside the
/// cache.
public struct StoreAndForwardDAO<Of: FObject>: ProxyDAO {
  public var delegate: any DAO<Of>
  private let daoKey: String
  /// nil when nobody knows who is signed in. Then nothing waits.
  private var sender: Sender?

  public init(delegate: any DAO<Of>, daoKey: String, x: Context) {
    (self.delegate, self.daoKey, sender) = (delegate, daoKey, x.sender)
    if let sender {
      var forwarder = self
      // the sender has the forwarder, and not the other way round
      forwarder.sender = nil
      sender.register(forwarder, daoKey)
    } else {
      log.error("\(daoKey): no change can wait, because no box has a userId")
    }
  }

  public var traits: DAOTraits {
    sender == nil ? delegate.traits : delegate.traits.union(.saf)
  }

  public func unsentChanges() async throws -> [UnsentChange] {
    try await sender?.list.changes().filter { $0.daoKey == daoKey } ?? []
  }

  /// The row as the server saved it, or as it is on the phone while the change
  /// waits.
  @discardableResult
  public func put(_ object: Of) async throws -> Of {
    guard let sender else { return try await delegate.put(object) }
    var row = object
    let start = try await start(of: object)
    guard !start.isNew || Self.setID(&row) else {
      return try await delegate.put(object)
    }
    let id = UnsentChange.id(daoKey, row.key)
    return try await sender.awaiting(id) { save in
      try await put(row, id, from: start, as: save, by: sender)
    }
  }

  private func put(
    _ row: Of,
    _ id: String,
    from start: UnsentChange.Start<Of>,
    as save: UUID,
    by sender: Sender
  ) async throws -> Of {
    let daoKey = daoKey
    let (old, new) = try await sender.list.update(id) { change in
      let old = change
      change = UnsentChange.edit(old, daoKey, from: start, to: row)
      return (old, change)
    }
    guard let new else { return try await unchanged(row) }
    sender.isWritten(new, by: save)
    let answer = try await send(new, over: old, by: sender)
    if case .saved(let json) = answer, let saved = Of(json: json) {
      return saved
    }
    // another round sent this change already, with what others changed
    if case .waits(nil) = answer, try await sender.list.rows.find(id) == nil {
      return try await unchanged(row)
    }
    return Of(json: new.wanted) ?? row
  }

  /// The cache says it. Before its first filling, the phone does not know the
  /// row, so the server is asked. With no answer the row counts as a new one.
  /// When the server has it after all, a person is asked before a value there
  /// is overwritten.
  private func start(of row: Of) async throws -> UnsentChange.Start<Of> {
    if let start = Edit.start(of: row) { return start }
    do {
      let there = try await delegate.live.find(row.objectID)
      return there.map { .row($0) } ?? .new
    } catch  where Self.isNoAnswer(error) { return .new }
  }

  /// Nothing goes out, and the server's row is the newest one there is.
  private func unchanged(_ row: Of) async throws -> Of {
    (try? await delegate.live.find(row.objectID)) ?? row
  }

  public func remove(_ object: Of) async throws {
    guard let sender else { return try await delegate.remove(object) }
    let id = UnsentChange.id(daoKey, object.key)
    try await sender.awaiting(id) { save in
      try await remove(object, id, as: save, by: sender)
    }
  }

  private func remove(
    _ object: Of,
    _ id: String,
    as save: UUID,
    by sender: Sender
  ) async throws {
    let daoKey = daoKey
    var old: UnsentChange?, new: UnsentChange?
    try await sender.discarding(id) {
      (old, new) = try await sender.list.update(id) { change in
        let old = change
        change = UnsentChange.removal(old, daoKey, of: object)
        return (old, change)
      }
      return old != nil && new == nil
    }
    if let new {
      sender.isWritten(new, by: save)
      _ = try await send(new, over: old, by: sender)
    }
  }

  /// Sends a change while the person waits. When the server refuses it, the
  /// person hears it here, and what waited before stays as it was.
  private func send(
    _ new: UnsentChange,
    over old: UnsentChange?,
    by sender: Sender
  ) async throws -> Forwarded {
    let answer = await sender.forward(new.id, self)
    switch answer {
    case .refused(let error, let edits):
      // the refusal can be about a newer edit that joined this one. Whoever
      // made that edit takes it back, and then this one goes again
      if edits != new.edits {
        // in this order: the newer save ends after it took its edit back
        let isAwaited = sender.hasNewerSave(than: new)
        let now = try await sender.list.rows.find(new.id)
        if isAwaited || now?.edits == new.edits {
          return try await send(new, over: old, by: sender)
        }
      }
      try await sender.list.update(new.id) { change in
        // a newer edit is on its way already
        guard change?.edits == edits else { return }
        if old?.waitsFor == .REFUSAL || edits != new.edits {
          change?.isRefused(error)
        } else {
          change = old
        }
      }
      throw error
    case .waits(let error): await sender.retry(after: error)
    case .saved, .removed:
      // the connection is there, so the others can go too
      Task { await sender.sendAll() }
    case .asks: break
    }
    return answer
  }

  /// The changes of the source, and the rows that this phone sent.
  public func listen() -> AsyncThrowingStream<DAOEvent, any Error> {
    guard let list = sender?.list else { return delegate.listen() }
    return AsyncThrowingStream { events in
      let id = list.listen(to: daoKey, events)
      let work = Task {
        // when it ends, the rows that this phone sends are still worth
        // listening for
        for await event in delegate.listenAgain() { events.yield(event) }
      }
      events.onTermination = { _ in
        work.cancel()
        list.leave(id)
      }
    }
  }
}

// MARK: New rows

extension StoreAndForwardDAO {
  /// Gives a new row its id, so that it can be found again when the answer
  /// gets lost. False when the row needs a connection: its id is a number from
  /// the server, or a text that a person types.
  private static func setID(_ row: inout Of) -> Bool {
    if Of.isJunction { return true }
    guard
      let id = Of.properties.first(where: { $0.name == "id" })
        as? Property<String>, id.visibility(.CREATE, row) != .RW
    else { return false }
    if id.get(row).isEmpty { id.set(&row, randomGUID()) }
    return true
  }
}

// MARK: Sending

extension StoreAndForwardDAO: Forwarder {
  func forward(_ id: String, by sender: Sender) async -> Forwarded {
    let list = sender.list
    guard let change = try? await list.rows.find(id) else {
      return .waits(nil)
    }
    // another edit can join while the server is asked for its row
    var edits = change.edits
    do {
      let there = try await rowOfServer(change, sender)
      let next = try await list.update(id) { change in
        guard let step = change?.start(over: there) else {
          return nil as (step: UnsentChange.Step<Of>, edits: Int)?
        }
        let edits = change?.edits ?? 0
        if case .done = step { change = nil }
        return (step, edits)
      }
      // that edit can also have taken the change back
      guard let next else { return .waits(nil) }
      edits = next.edits
      return try await take(next.step, id, list)
    } catch  where Self.isNoAnswer(error) { return .waits(error) } catch {
      return .refused(error, edits: edits)
    }
  }

  private func rowOfServer(_ change: UnsentChange, _ sender: Sender)
    async throws -> Of?
  {
    try await sender.confirm()
    let there = try await delegate.live.find(change.objectID(in: Of.self))
    // another user may not see the row. Then a person must not be asked about
    // it, and a new row must not go out as that user
    if there == nil { try await sender.confirm(again: true) }
    return there
  }

  private func take(
    _ step: UnsentChange.Step<Of>,
    _ id: String,
    _ list: UnsentList
  ) async throws -> Forwarded {
    switch step {
    case .ask: return .asks
    case .done(let row?): return isSaved(row, list)
    case .done(nil): return isRemoved(id, list)
    case .put(let row):
      let answer = try await delegate.put(row)
      try await list.update(id) { $0 = $0?.isSaved(row, as: answer) }
      return isSaved(answer, list)
    case .remove(let row):
      try await delegate.remove(row)
      try await list.update(id) { $0 = $0?.isRemoved() }
      list.tell(daoKey, .remove(row.json))
      return .removed
    }
  }

  private func isSaved(_ row: Of, _ list: UnsentList) -> Forwarded {
    list.tell(daoKey, .put(row.json))
    return .saved(row.json)
  }

  private func isRemoved(_ id: String, _ list: UnsentList) -> Forwarded {
    let key = id.dropFirst(UnsentChange.id(daoKey, "").count)
    list.tell(daoKey, .remove(["id": .string(String(key))]))
    return .removed
  }

  /// Nobody knows what the server says, or the phone could not write down what
  /// it said.
  private static func isNoAnswer(_ error: any Error) -> Bool {
    OfflineBox.isNoAnswer(error) || error is CancellationError
      || error is CocoaError || error is FileSystemStorage.Cleared
  }

  func references(of change: UnsentChange) -> [String] {
    guard let row = Of(json: change.wanted) else { return [] }
    let before = change.isNew ? nil : Of(json: change.before)
    return Of.properties.compactMap { property in
      guard case .reference(let daoKey) = property.view else { return nil }
      let key = Self.text(of: property, in: row)
      // the server has the old row, and what that one points at
      if let before, Self.text(of: property, in: before) == key { return nil }
      return UnsentChange.id(daoKey, key)
    }
  }

  private static func text(of property: some PropertyInfo, in row: Of) -> String
  { property.get(row).json.text }

  func canRead(_ change: UnsentChange) -> Bool {
    change.isReadable(as: Of.self)
  }
}

// MARK: What a person decides

extension StoreAndForwardDAO {
  func keepMine(_ change: UnsentChange, by sender: Sender) async throws {
    try await decide(change, sender) { $0?.takeMine(as: Of.self) }
  }

  func takeTheirs(_ change: UnsentChange, by sender: Sender) async throws {
    try await decide(change, sender) { change in
      change = change?.takingTheirs(as: Of.self)
    }
  }

  /// What is left of the change goes out, and the row that the person was shown
  /// is the newest one that this phone knows.
  private func decide(
    _ shown: UnsentChange,
    _ sender: Sender,
    _ decision: @Sendable (inout UnsentChange?) -> Void
  ) async throws {
    guard let left = try await sender.list.replace(shown, decision) else {
      return
    }
    if !shown.theirs.isNull {
      sender.list.tell(daoKey, .put(shown.theirs))
    } else if left.isEmpty {
      _ = isRemoved(shown.id, sender.list)
    }
    if let change = left.first { await sender.sendDecided(change, self) }
  }

  /// The change goes, and the row is again what the server has.
  func giveUp(_ shown: UnsentChange, by sender: Sender) async throws {
    var isDecided = false
    try await sender.discarding(shown.id) {
      isDecided = try await sender.list.replace(shown, { $0 = nil }) != nil
      return isDecided && shown.isNew
    }
    guard isDecided else { return }
    let known = shown.theirs.isNull ? shown.before : shown.theirs
    if known.isNull || shown.waitsFor == .REMOVED_ROW {
      _ = isRemoved(shown.id, sender.list)
    } else {
      sender.list.tell(daoKey, .put(known))
    }
    if let there = try? await delegate.live.find(
      shown.objectID(in: Of.self)
    ) {
      sender.list.tell(daoKey, .put(there.json))
    }
  }
}

private let log = Logger(subsystem: "foam", category: "saf")
