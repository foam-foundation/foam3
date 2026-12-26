/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// foam3's foam.uuid.randomGUID. A DAO gives a new row such an id when the row
/// has none. So the phone can set the id itself. Then, if the reply to a save
/// gets lost, the row can still be found, changed and removed.
public func randomGUID() -> String { UUID().uuidString.lowercased() }

/// Rows of one class that can be found, saved, removed and queried (foam3's
/// foam.dao.DAO). A `ClientDAO` has them on a server and an `MDAO` in memory.
/// A `ProxyDAO` goes around another DAO and changes what a call does.
///
/// `where`, `orderBy`, `skip` and `limit` give a narrower DAO, so a query is
/// built up and nothing is read before `select`, `count` or `removeAll`.
public protocol DAO<Of>: Sendable {
  associatedtype Of: FObject

  func find(_ id: some FoamValue) async throws -> Of?
  /// The row as it was saved: a DAO can fill in values, such as the id.
  @discardableResult func put(_ object: Of) async throws -> Of
  func remove(_ object: Of) async throws

  /// Puts the rows of the query into the sink. This is where `where`, `orderBy`
  /// and the others end. A decorator that has to change every read overrides
  /// it.
  func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws -> S where S.Of == Of
  func removeAll_(
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws

  /// The changes of the whole DAO as they happen, whatever the query is: read
  /// again after `.reset`. The stream ends with an error when the connection
  /// breaks.
  func listen() -> AsyncThrowingStream<DAOEvent, any Error>
  /// A command for one of the DAOs in the chain. Its answer is null when none
  /// of them knows it.
  @discardableResult func cmd(_ command: JSON) async throws -> JSON

  /// The same DAO with every read answered by its source, and not by a copy on
  /// the phone. A save that starts from a row reads the row here.
  var live: any DAO<Of> { get }

  /// Reads the source again where the phone has a copy of its rows. Without a
  /// copy it does nothing.
  func refresh() async throws

  /// The changes that a DAO on the way to the server still has to send. A DAO
  /// that has such changes tells in `listen` which row the server saved.
  func unsentChanges() async throws -> [UnsentChange]

  /// What the DAOs of the chain do for a screen.
  var traits: DAOTraits { get }
}

/// What the DAOs of a chain do for a screen, with the names of the settings of
/// foam3's EasyDAO.
public struct DAOTraits: OptionSet, Sendable {
  public let rawValue: Int
  public init(rawValue: Int) { self.rawValue = rawValue }

  /// The phone has a copy of the rows, and `listen` tells how it changes.
  public static let cache = Self(rawValue: 1)
  /// A change waits on the phone while there is no connection.
  public static let saf = Self(rawValue: 2)
  /// Every write is an error.
  public static let readOnly = Self(rawValue: 4)
}

extension DAO {
  public var live: any DAO<Of> { self }
  public func refresh() async throws {}
  public func unsentChanges() async throws -> [UnsentChange] { [] }
  public var traits: DAOTraits { [] }

  public func `where`(_ predicate: Predicate) -> any DAO<Of> {
    FilteredDAO(delegate: self, predicate: predicate)
  }

  public func orderBy(_ order: Order) -> any DAO<Of> {
    OrderedDAO(delegate: self, order: order)
  }

  public func orderBy<Value>(_ property: Property<Value>) -> any DAO<Of> {
    orderBy(ASC(property))
  }

  public func skip(_ count: Int) -> any DAO<Of> {
    SkipDAO(delegate: self, skip: count)
  }

  public func limit(_ count: Int) -> any DAO<Of> {
    LimitedDAO(delegate: self, limit: count)
  }

  public func select() async throws -> [Of] {
    try await select(ArraySink()).array
  }

  /// The sink with the rows in it: `select(Max(Barn.STALLS)).value`.
  public func select<S: Sink>(_ sink: S) async throws -> S where S.Of == Of {
    try await select_(
      sink,
      skip: 0,
      limit: .max,
      order: nil,
      predicate: nil
    )
  }

  public func count() async throws -> Int { try await select(Count()).value }

  /// `listen`, and again each time that the connection broke, after a time that
  /// grows with each failure. A server reports a `reset` when it starts, so
  /// nobody misses what changed meanwhile. It ends when the DAO ends it, or
  /// cannot report its changes.
  public func listenAgain(
    after pause: Duration = .seconds(1)
  ) -> AsyncStream<DAOEvent> {
    AsyncStream { events in
      let work = Task {
        defer { events.finish() }
        var failures = 0
        while !Task.isCancelled {
          do {
            for try await event in listen() {
              failures = 0
              events.yield(event)
            }
            return
          } catch is ListenUnsupported { return } catch {
            // what changes from now on is not reported
            if failures == 0 { events.yield(.reset) }
            let time = min(pause * (1 << min(failures, 10)), .seconds(60))
            failures += 1
            try? await Task.sleep(for: time)
          }
        }
      }
      events.onTermination = { _ in work.cancel() }
    }
  }

  /// Removes every row of the query. Without a `where` that is every row.
  public func removeAll() async throws {
    try await removeAll_(skip: 0, limit: .max, order: nil, predicate: nil)
  }
}
