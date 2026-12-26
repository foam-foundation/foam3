/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// Rows of another DAO that belong to a record, such as the gates of a barn
/// (foam3's Relationship).
public struct Relationship<Of: FObject>: Sendable {
  public let name: String
  public let label: String
  /// The DAO of those rows.
  public let daoKey: String
  private let ofRecord: @Sendable (Of) -> any RelationshipOfRecord

  /// One to many: each of those rows has a reference to the record.
  /// - canCreate: false when the reference of a new row could not be saved.
  public init(
    _ name: String,
    label: String,
    daoKey: String,
    targetProperty: Property<Of.ID>,
    canCreate: Bool = true
  ) where Of: Identifiable, Of.ID: FoamValue {
    (self.name, self.label, self.daoKey) = (name, label, daoKey)
    ofRecord = {
      OneToMany(sourceId: $0.id, property: targetProperty, canCreate: canCreate)
    }
  }

  /// Many to many: the junction DAO has a row for each pair.
  /// - canCreate: false when a row of the junction needs more than its two ids.
  public init<Target: FObject, Junction: FObject>(
    _ name: String,
    label: String,
    daoKey: String,
    of _: Target.Type,
    junctionDAOKey: String,
    junction _: Junction.Type,
    sourceProperty: Property<Of.ID>,
    targetProperty: any PropertyInfo,
    canCreate: Bool = true
  ) where Of: Identifiable, Of.ID: FoamValue {
    (self.name, self.label, self.daoKey) = (name, label, daoKey)
    ofRecord = {
      ManyToMany<Target, Junction, Of.ID>(
        sourceId: $0.id,
        sourcePermission: Of.classInfo.permission("update", id: $0.key),
        junctionDAOKey: junctionDAOKey,
        sourceProperty: sourceProperty,
        junctionTarget: targetProperty,
        canCreate: canCreate
      )
    }
  }

  public func of(_ record: Of) -> any RelationshipOfRecord { ofRecord(record) }
}

/// A relationship of one record: which rows belong to it, and how a new row
/// comes to belong to it.
public protocol RelationshipOfRecord: Sendable {
  /// The reference to the record, where the rows have one.
  var targetProperty: (any PropertyInfo)? { get }
  func predicate(_ x: Context) async throws -> Predicate
  /// Whether a person can link a new row to the record.
  func canAdd(_ x: Context) async throws -> Bool
  /// Links a row that is not saved yet, where the row itself has the reference.
  func adaptTarget(_ target: inout some FObject)
  /// Links a row that is saved, where a junction does it. A second time changes
  /// nothing.
  func add(_ target: some FObject, _ x: Context) async throws
}

private struct OneToMany<ID: FoamValue>: RelationshipOfRecord {
  let sourceId: ID
  let property: Property<ID>
  let canCreate: Bool

  var targetProperty: (any PropertyInfo)? { property }
  func predicate(_: Context) -> Predicate { EQ(property, sourceId) }
  func canAdd(_: Context) -> Bool { canCreate }
  func adaptTarget(_ target: inout some FObject) { target[property] = sourceId }
  func add(_: some FObject, _: Context) {}
}

private struct ManyToMany<Target: FObject, Junction: FObject, ID: FoamValue>:
  RelationshipOfRecord
{
  let sourceId: ID
  let sourcePermission: String
  let junctionDAOKey: String
  let sourceProperty: Property<ID>
  let junctionTarget: any PropertyInfo
  let canCreate: Bool

  var targetProperty: (any PropertyInfo)? { nil }
  func predicate(_ x: Context) async throws -> Predicate {
    let junctions: [Junction] = try await x.dao(junctionDAOKey).where(
      EQ(sourceProperty, sourceId)
    ).select()
    return IN(
      Target.untypedID,
      junctions.compactMap { $0.instance_.storedValue(of: junctionTarget) }
    )
  }

  /// A server can count a link as a change of the record, and refuse it to a
  /// person who may not change the record.
  func canAdd(_ x: Context) async throws -> Bool {
    guard canCreate else { return false }
    async let junction = x.check(Junction.classInfo.permission("create"))
    async let source = x.check(sourcePermission)
    let (canLink, canUpdate) = try await (junction, source)
    return canLink && canUpdate
  }

  func adaptTarget(_: inout some FObject) {}
  func add(_ target: some FObject, _ x: Context) async throws {
    let junction = Junction {
      $0[sourceProperty] = sourceId
      $0.instance_.values[junctionTarget.name] = target[Target.untypedID]
    }
    try await x.dao(junctionDAOKey).put(junction)
  }
}
