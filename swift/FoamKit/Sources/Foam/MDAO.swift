/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import OSLog

/// Rows in memory (foam3's foam.dao.MDAO). A query is answered here, by the
/// same rules as on the server, and `listen` tells every change. With a journal
/// it is what a `JDAO` works with.
public actor MDAO<Of: FObject>: DAO {
  private var rows: [String: Of]
  private var listeners:
    [UUID: AsyncThrowingStream<DAOEvent, any Error>.Continuation] = [:]

  private var journal: F3FileJournal<Of>?
  private var isReplayed = false
  /// The rows are a whole copy of a source, which can have no rows at all.
  private var isCopy = false
  /// What changed while the source was read. The rows that arrive then can be
  /// older than these.
  private var changedInLoad: [String: Of?]?

  public init(_ rows: [Of] = []) { self.rows = Self.byKey(rows) }

  init(journal: F3FileJournal<Of>) {
    rows = [:]
    self.journal = journal
  }

  private static func byKey(_ rows: [Of]) -> [String: Of] {
    Dictionary(rows.map { ($0.key, $0) }) { _, last in last }
  }

  /// Reads the journal before the first call. When it cannot be read now, the
  /// next call tries again: to go on with no rows would overwrite the file.
  private func replay() throws {
    guard journal != nil else { return }
    do { try journal?.storage.check() } catch {
      rows = [:]
      throw error
    }
    guard !isReplayed else { return }
    if let found = try journal?.replay() { (rows, isCopy) = (found, true) }
    isReplayed = true
  }

  public func find(_ id: some FoamValue) async throws -> Of? {
    try replay()
    return rows[Self.key(id.json)]
  }

  @discardableResult
  public func put(_ object: Of) async throws -> Of {
    try replay()
    try change(object.key, to: object)
    return object
  }

  public func remove(_ object: Of) async throws {
    try replay()
    try change(object.key, to: nil)
  }

  /// Changes one row in one step, so that nobody comes between the reading and
  /// the writing.
  func update<Answer: Sendable>(
    _ key: String,
    _ change: @Sendable (inout Of?) throws -> Answer
  ) throws -> Answer {
    try replay()
    var row = rows[key]
    let answer = try change(&row)
    if row != rows[key] { try self.change(key, to: row) }
    return answer
  }

  /// A change that the journal cannot take has not happened.
  private func change(_ key: String, to new: Of?) throws {
    let old = rows[key]
    guard old != nil || new != nil else { return }
    rows[key] = new
    do { try journal?.write(new, over: old, rows: rows) } catch {
      rows[key] = old
      throw error
    }
    tell(new.map { .put($0.json) } ?? .remove(old?.json ?? .null))
  }

  /// Whether this is a copy of a source, from this run of the app or from an
  /// earlier one.
  func isLoaded() throws -> Bool {
    try replay()
    return isCopy
  }

  func startLoad() { changedInLoad = [:] }
  func endLoad() { changedInLoad = nil }

  /// Replaces all rows in one step, so that nobody reads a half of them
  /// (foam3's MDAO.bulkLoad). What changed since `startLoad` stays, and the
  /// changes that the source does not have yet are laid over its rows.
  func bulkLoad(_ all: [Of], unsent: [UnsentChange]) throws {
    try journal?.storage.check()
    rows = Self.byKey(all)
    for (key, row) in changedInLoad ?? [:] { rows[key] = row }
    for change in unsent {
      rows[change.objId] = change.laid(over: rows[change.objId])
    }
    (isCopy, isReplayed, changedInLoad) = (true, true, nil)
    tell(.reset)
    writeCopy { try $0.compact(rows) }
  }

  /// A change that the source has already. It is not undone when the journal
  /// cannot take it: the source is right, and the rows are read again when the
  /// app starts.
  func mirror(_ row: Of?, key: String) {
    changedInLoad?.updateValue(row, forKey: key)
    guard (try? isLoaded()) == true, rows[key] != row else { return }
    let old = rows[key]
    rows[key] = row
    tell(row.map { .put($0.json) } ?? .remove(old?.json ?? .null))
    writeCopy { try $0.write(row, over: old, rows: rows) }
  }

  /// A row with a change on it that the source does not have yet. `bulkLoad`
  /// lays the change over the newer row by itself.
  func show(_ row: Of, key: String) {
    let changed = changedInLoad
    mirror(row, key: key)
    changedInLoad = changed
  }

  private func writeCopy(_ write: (inout F3FileJournal<Of>) throws -> Void) {
    guard var journal else { return }
    do { try write(&journal) } catch {
      log.error("a copy was not written: \(error)")
    }
    self.journal = journal
  }

  public func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws -> S where S.Of == Of {
    var sink = sink
    for row in try found(skip, limit, order, predicate) { sink.put(row) }
    return sink
  }

  public func removeAll_(
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws {
    for row in try found(skip, limit, order, predicate) {
      try await remove(row)
    }
  }

  @discardableResult
  public func cmd(_: JSON) async throws -> JSON { .null }

  /// The rows of a query. Those that the order leaves equal are sorted by their
  /// id, as on the server.
  private func found(
    _ skip: Int,
    _ limit: Int,
    _ order: Order?,
    _ predicate: Predicate?
  ) throws -> [Of] {
    try replay()
    let id = Of.untypedID
    let matching = try rows.values.filter { try predicate?.f($0) ?? true }
      .map { (row: $0, id: $0[id]) }
    let sorted = try matching.sorted { a, b in
      let first = try order?.compare(a.row, b.row) ?? .orderedSame
      return first == .orderedSame ? a.id < b.id : first == .orderedAscending
    }
    return sorted.dropFirst(max(0, skip)).prefix(max(0, limit)).map(\.row)
  }

  /// The id of a junction has two parts.
  private static func key(_ id: JSON) -> String {
    if case .object = id { id.key } else { id.text }
  }

  public nonisolated func listen() -> AsyncThrowingStream<
    DAOEvent, any Error
  > {
    AsyncThrowingStream { events in
      let id = UUID()
      events.onTermination = { _ in Task { await self.leave(id) } }
      Task { await self.join(id, events) }
    }
  }

  private func join(
    _ id: UUID,
    _ events: AsyncThrowingStream<DAOEvent, any Error>.Continuation
  ) {
    listeners[id] = events
    events.yield(.reset)
  }

  private func leave(_ id: UUID) { listeners[id] = nil }
  private func tell(_ event: DAOEvent) {
    for listener in listeners.values { listener.yield(event) }
  }
}

private let log = Logger(subsystem: "foam", category: "dao")
