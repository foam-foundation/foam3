/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// The three-way rule for one row: what the person changed goes on the row of
/// the server, and what somebody else changed there stays. foam3 has no class
/// for it: its SyncDAO lets the newest row win.
struct Merge<Of: FObject> {
  /// The row of the server with the changes of the person on it.
  private(set) var row: Of
  /// The names of the properties that both sides changed, each to another
  /// value.
  private(set) var conflicts: [String] = []
  /// Whether `row` has something that the server does not have.
  private(set) var isChange = false

  /// - before: the row that the person started from. Without one, every
  ///   property that differs is a conflict.
  /// - sent: the row that was sent and got no answer. The server can have it,
  ///   and then its values are not those of somebody else.
  init(before: Of?, mine: Of, sent: Of?, theirs: Of) {
    row = theirs
    let rows = [before, mine, sent, theirs].compactMap(\.self)
    for property in StoredProperty.all(in: rows) {
      let isSame = { (a: Of?, b: Of) in
        a.map { property.isSame($0, b) } ?? false
      }
      if isSame(mine, theirs) { continue }
      let isUntouched = isSame(before, theirs) || isSame(sent, theirs)
      if !isUntouched {
        if isSame(before, mine) { continue }
        conflicts.append(property.name)
      }
      property.copy(from: mine, to: &row)
      isChange = true
    }
  }
}

/// A value that a row keeps: a property of its model, or a name that this app
/// does not know. A value that is worked out is not one.
struct StoredProperty {
  let name: String
  private let shortName: String?
  /// What a row without a value has. A property that is worked out has none.
  private let value: JSON?
  private let areSame: @Sendable (JSON, JSON) -> Bool
  /// Whether this app can read a value.
  private let reads: @Sendable (JSON) -> Bool

  private init(_ property: some PropertyInfo) {
    (name, shortName) = (property.name, property.shortName)
    value = property.expression == nil ? property.value.json : nil
    areSame = Self.areSame(property)
    reads = Self.reads(property)
  }

  private init(unknown name: String) {
    (self.name, shortName, value) = (name, nil, nil)
    areSame = JSON.areSame
    reads = { _ in false }
  }

  static func all<Of: FObject>(in rows: [Of]) -> [Self] {
    let known = Of.properties.map { Self($0) }
    let names = Set(known.flatMap { [$0.name, $0.shortName] })
    let others = Set(rows.flatMap(\.instance_.values.keys)).filter {
      !names.contains($0)
    }
    return known + others.sorted().map(Self.init(unknown:))
  }

  /// The properties in which two rows differ.
  static func changed<Of: FObject>(from old: Of, to new: Of) -> [Self] {
    all(in: [old, new]).filter { !$0.isSame(old, new) }
  }

  func isSame(_ a: some FObject, _ b: some FObject) -> Bool {
    switch (get(a), get(b)) {
    case (let a?, let b?): areSame(a, b)
    case (nil, nil): true
    default: false
    }
  }

  func isReadable(in row: some FObject) -> Bool { get(row).map(reads) ?? true }

  /// Copies the value as it is stored, so that one which this app cannot read
  /// stays whole.
  func copy<Of: FObject>(from: Of, to: inout Of) {
    if let shortName { to.instance_.values[shortName] = nil }
    to.instance_.values[name] = get(from)
  }

  private func get(_ row: some FObject) -> JSON? {
    let values = row.instance_.values
    let stored = values[name] ?? shortName.flatMap { values[$0] }
    // null is the default, as on the web
    return stored?.isNull == false ? stored : value
  }

  private static func areSame<P: PropertyInfo>(_: P)
    -> @Sendable (JSON, JSON) -> Bool
  { P.Value.areSame }

  private static func reads<P: PropertyInfo>(_: P) -> @Sendable (JSON) -> Bool {
    { P.Value(json: $0) != nil }
  }
}

extension FObject {
  /// Two nested records are the same when each of their properties is, whether
  /// a value is set or is the default.
  public static func areSame(_ a: JSON, _ b: JSON) -> Bool {
    if a == b { return true }
    guard let a = Self(json: a), let b = Self(json: b) else { return false }
    return a.instance_.cls == b.instance_.cls
      && StoredProperty.changed(from: a, to: b).isEmpty
  }

  /// This row with what changed from one row to another.
  func with(changesFrom old: Self, to new: Self) -> Self {
    var row = self
    for property in StoredProperty.changed(from: old, to: new) {
      property.copy(from: new, to: &row)
    }
    return row
  }
}
