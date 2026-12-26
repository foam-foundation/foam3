/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// Rows in memory (foam3's foam.dao.MDAO). A query is answered here, by the
/// same rules as on the server, and `listen` tells every change. With a journal
/// it is what a `JDAO` works with.
public actor MDAO<Of: FObject>: DAO {
  private var rows: [String: Of]
  private var listeners:
    [UUID: AsyncThrowingStream<DAOEvent, any Error>.Continuation] = [:]

  private var journal: F3FileJournal<Of>?
  private var isReplayed = false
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
    if let found = try journal?.replay() { rows = found }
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
