/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// A DAO read as rows of another class (foam3's foam.dao.AdapterDAO). An app
/// can put a DAO of its own `Menu` in place, and a screen asks the same daoKey
/// for a `FoamMenu`. A row keeps every value on the way, also one that the
/// other class does not have.
struct AdapterDAO<Of: FObject, Delegate: DAO>: DAO {
  let delegate: Delegate

  var live: any DAO<Of> {
    let live: any DAO = delegate.live
    return adapted(live, to: Of.self)
  }

  func find(_ id: some FoamValue) async throws -> Of? {
    try await delegate.find(id).flatMap { Of(json: $0.json) }
  }

  func put(_ object: Of) async throws -> Of {
    guard let row = Delegate.Of(json: object.json) else { return object }
    return Of(json: try await delegate.put(row).json) ?? object
  }

  func remove(_ object: Of) async throws {
    if let row = Delegate.Of(json: object.json) {
      try await delegate.remove(row)
    }
  }

  func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws -> S where S.Of == Of {
    try await delegate.select_(
      AdapterSink<Delegate.Of, S>(delegate: sink),
      skip: skip,
      limit: limit,
      order: order,
      predicate: predicate
    ).delegate
  }

  func removeAll_(
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws {
    try await delegate.removeAll_(
      skip: skip,
      limit: limit,
      order: order,
      predicate: predicate
    )
  }

  func listen() -> AsyncThrowingStream<DAOEvent, any Error> {
    delegate.listen()
  }

  func refresh() async throws { try await delegate.refresh() }

  func unsentChanges() async throws -> [UnsentChange<Of>] {
    try await delegate.unsentChanges().map { change in
      UnsentChange(
        before: change.before.flatMap { Of(json: $0.json) },
        wanted: change.wanted.flatMap { Of(json: $0.json) }
      )
    }
  }

  func cmd(_ command: JSON) async throws -> JSON {
    try await delegate.cmd(command)
  }
}

func adapted<Of: FObject, Delegate: DAO>(_ dao: Delegate, to _: Of.Type)
  -> any DAO<Of>
{
  AdapterDAO<Of, Delegate>(delegate: dao)
}

private struct AdapterSink<Of: FObject, Delegate: Sink>: Sink {
  var delegate: Delegate

  mutating func put(_ object: Of) {
    if let row = Delegate.Of(json: object.json) { delegate.put(row) }
  }
  var json: JSON? { delegate.json }
  mutating func read(_ json: JSON) { delegate.read(json) }
}
