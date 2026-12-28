/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// A DAO around another DAO, its `delegate` (foam3's foam.dao.ProxyDAO). Each
/// call goes to the delegate, so a decorator has only the calls that it
/// changes:
///
///     struct OnlyNamedBarns: ProxyDAO {
///       var delegate: any DAO<Barn>
///       func put(_ barn: Barn) async throws -> Barn {
///         guard !barn.name.isEmpty else { throw NoName() }
///         return try await delegate.put(barn)
///       }
///     }
///
/// A decorator is a struct, and its `delegate` is a `var`: `live` is the same
/// decorator around another delegate. What it has to remember goes into an
/// actor of its own.
public protocol ProxyDAO<Of>: DAO {
  // named again, so that Swift takes it from the type of `delegate`
  associatedtype Of
  var delegate: any DAO<Of> { get set }
}

extension ProxyDAO {
  public func find(_ id: some FoamValue) async throws -> Of? {
    try await delegate.find(id)
  }

  @discardableResult
  public func put(_ object: Of) async throws -> Of {
    try await delegate.put(object)
  }

  public func remove(_ object: Of) async throws {
    try await delegate.remove(object)
  }

  public func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws -> S where S.Of == Of {
    try await delegate.select_(
      sink,
      skip: skip,
      limit: limit,
      order: order,
      predicate: predicate
    )
  }

  public func removeAll_(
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

  public func listen() -> AsyncThrowingStream<DAOEvent, any Error> {
    delegate.listen()
  }

  @discardableResult
  public func cmd(_ command: JSON) async throws -> JSON {
    try await delegate.cmd(command)
  }

  public func refresh() async throws { try await delegate.refresh() }

  public func unsentChanges() async throws -> [UnsentChange] {
    try await delegate.unsentChanges()
  }

  public var traits: DAOTraits { delegate.traits }

  public var live: any DAO<Of> {
    var live = self
    live.delegate = delegate.live
    return live
  }
}

/// Only the rows for which the predicate is true (foam3's
/// foam.dao.FilteredDAO).
struct FilteredDAO<Of: FObject>: ProxyDAO {
  var delegate: any DAO<Of>
  let predicate: Predicate

  func find(_ id: some FoamValue) async throws -> Of? {
    guard let found = try await delegate.find(id), try predicate.f(found)
    else { return nil }
    return found
  }

  func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws -> S where S.Of == Of {
    try await delegate.select_(
      sink,
      skip: skip,
      limit: limit,
      order: order,
      predicate: both(predicate)
    )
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
      predicate: both(predicate)
    )
  }

  /// A row that does not belong here (any more) is reported as removed, so that
  /// a cache lets go of it. foam3's PredicatedSink does not report it at all.
  func listen() -> AsyncThrowingStream<DAOEvent, any Error> {
    let all = delegate.listen()
    return AsyncThrowingStream { events in
      let work = Task {
        do {
          for try await event in all { events.yield(filtered(event)) }
          events.finish()
        } catch { events.finish(throwing: error) }
      }
      events.onTermination = { _ in work.cancel() }
    }
  }

  private func filtered(_ event: DAOEvent) -> DAOEvent {
    guard case .put(let json) = event, let row = Of(json: json),
      (try? predicate.f(row)) == false
    else { return event }
    return .remove(json)
  }

  private func both(_ other: Predicate?) -> Predicate {
    other.map { AND(predicate, $0) } ?? predicate
  }
}

/// The rows in an order, unless the caller asks for another one (foam3's
/// foam.dao.OrderedDAO).
struct OrderedDAO<Of: FObject>: ProxyDAO {
  var delegate: any DAO<Of>
  let order: Order

  func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws -> S where S.Of == Of {
    try await delegate.select_(
      sink,
      skip: skip,
      limit: limit,
      order: order ?? self.order,
      predicate: predicate
    )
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
      order: order ?? self.order,
      predicate: predicate
    )
  }
}

/// The rows after the first ones (foam3's foam.dao.SkipDAO).
struct SkipDAO<Of: FObject>: ProxyDAO {
  var delegate: any DAO<Of>
  let skip: Int

  func select_<S: Sink>(
    _ sink: S,
    skip _: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws -> S where S.Of == Of {
    try await delegate.select_(
      sink,
      skip: skip,
      limit: limit,
      order: order,
      predicate: predicate
    )
  }

  func removeAll_(
    skip _: Int,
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
}

/// No more rows than this (foam3's foam.dao.LimitedDAO).
struct LimitedDAO<Of: FObject>: ProxyDAO {
  var delegate: any DAO<Of>
  let limit: Int

  func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws -> S where S.Of == Of {
    try await delegate.select_(
      sink,
      skip: skip,
      limit: min(self.limit, limit),
      order: order,
      predicate: predicate
    )
  }

  func removeAll_(
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws {
    try await delegate.removeAll_(
      skip: skip,
      limit: min(self.limit, limit),
      order: order,
      predicate: predicate
    )
  }
}
