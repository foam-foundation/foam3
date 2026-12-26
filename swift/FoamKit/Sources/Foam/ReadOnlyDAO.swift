/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// The row is in a `ReadOnlyDAO`.
public struct CannotChange: Error {}

/// Rows that can be read and not changed (foam3's foam.dao.ReadOnlyDAO). As in
/// foam3, a command does nothing.
public struct ReadOnlyDAO<Of: FObject>: ProxyDAO {
  public var delegate: any DAO<Of>

  public init(delegate: any DAO<Of>) { self.delegate = delegate }

  public var traits: DAOTraits { delegate.traits.union(.readOnly) }

  public func put(_: Of) async throws -> Of { throw CannotChange() }
  public func remove(_: Of) async throws { throw CannotChange() }
  public func removeAll_(
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  )
    async throws
  { throw CannotChange() }
  public func cmd(_: JSON) async throws -> JSON { .null }
}
