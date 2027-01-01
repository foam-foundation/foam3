/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// A condition on a row (foam.mlang.predicate). A server gets it as JSON, and
/// `f` answers it on the phone.
public struct Predicate: Sendable {
  let json: JSON

  /// A predicate as it is stored, such as the one in a menu's config. It goes
  /// to the server as it is.
  public init(json: JSON) { self.json = json }

  private init(_ cls: String, _ fields: [String: JSON]) {
    json = .object(
      fields.merging(["class": .string("foam.mlang.predicate." + cls)]) {
        _,
        cls in cls
      }
    )
  }

  static func binary(_ cls: String, _ property: any PropertyInfo, _ value: JSON)
    -> Predicate
  {
    Predicate(cls, ["arg1": property.json, "arg2": value])
  }

  static func nary(_ cls: String, _ predicates: [Predicate]) -> Predicate {
    Predicate(cls, ["args": .array(predicates.map(\.json))])
  }

  static func has(_ property: any PropertyInfo) -> Predicate {
    Predicate("Has", ["arg1": property.json])
  }

  static func not(_ predicate: Predicate) -> Predicate {
    Predicate("Not", ["arg1": predicate.json])
  }
}

private func constant(_ value: JSON) -> JSON {
  ["class": "foam.mlang.Constant", "value": value]
}

public func EQ<Value>(_ property: Property<Value>, _ value: Value) -> Predicate
{
  .binary("Eq", property, constant(value.inQuery))
}

public func NEQ<Value>(_ property: Property<Value>, _ value: Value) -> Predicate
{
  .binary("Neq", property, constant(value.inQuery))
}

public func GT<Value>(_ property: Property<Value>, _ value: Value) -> Predicate
{
  .binary("Gt", property, constant(value.inQuery))
}

public func GTE<Value>(_ property: Property<Value>, _ value: Value) -> Predicate
{
  .binary("Gte", property, constant(value.inQuery))
}

public func LT<Value>(_ property: Property<Value>, _ value: Value) -> Predicate
{
  .binary("Lt", property, constant(value.inQuery))
}

public func LTE<Value>(_ property: Property<Value>, _ value: Value) -> Predicate
{
  .binary("Lte", property, constant(value.inQuery))
}

public func IN<Value>(
  _ property: Property<Value>,
  _ values: some Sequence<Value>
) -> Predicate {
  .binary(
    "In",
    property,
    [
      "class": "foam.mlang.ArrayConstant",
      "value": .array(values.map(\.inQuery))
    ]
  )
}

public func AND(_ predicates: Predicate...) -> Predicate {
  .nary("And", predicates)
}

public func OR(_ predicates: Predicate...) -> Predicate { OR(predicates) }
public func OR(_ predicates: [Predicate]) -> Predicate {
  .nary("Or", predicates)
}

/// The property contains this text. Upper and lower case do not matter.
public func CONTAINS_IC(_ property: any PropertyInfo, _ text: String)
  -> Predicate
{
  .binary("ContainsIC", property, constant(.string(text)))
}

/// It has a value. The server keeps a field with none as null or as "", so EQ
/// with "" would miss rows.
public func HAS(_ property: any PropertyInfo) -> Predicate { .has(property) }
public func NOT(_ predicate: Predicate) -> Predicate { .not(predicate) }

/// How rows are sorted (foam.mlang.order).
public struct Order: Sendable {
  let json: JSON
}

public func ASC(_ property: any PropertyInfo) -> Order {
  Order(json: property.json)
}

public func DESC(_ property: any PropertyInfo) -> Order {
  Order(json: ["class": "foam.mlang.order.Desc", "arg1": property.json])
}

/// A predicate, an order or a sink that this app cannot work out. foam3 has
/// more of them than this package. An unread one is a fault, and not a reason
/// to answer with every row.
public struct UnreadableQuery: Error {
  /// The class that is not known here.
  let id: String
}

extension Predicate {
  /// Whether this row belongs to the answer (foam3's `f`).
  public func f(_ object: some FObject) throws -> Bool {
    try Self.f(json, object)
  }

  private static func f(_ predicate: JSON, _ object: some FObject) throws
    -> Bool
  {
    if predicate.isNull { return true }
    let isTrue = { try f($0, object) }
    let parts = { [JSON](json: predicate["args"]) ?? [] }
    let arg1 = { try argument(predicate["arg1"], object) }
    let arg2 = { try argument(predicate["arg2"], object) }
    switch predicate.shortClass {
    case "True": return true
    case "False": return false
    case "And": return try parts().allSatisfy(isTrue)
    case "Or": return try parts().contains(where: isTrue)
    case "Not": return try !isTrue(predicate["arg1"])
    // false is a value, as in Java
    case "Has": return try arg1() == false || !arg1().isUnset
    case "Eq": return try arg1().compare(arg2()) == .orderedSame
    case "Neq": return try arg1().compare(arg2()) != .orderedSame
    case "Lt": return try arg1() < arg2()
    case "Lte": return try !(arg2() < arg1())
    case "Gt": return try arg2() < arg1()
    case "Gte": return try !(arg1() < arg2())
    case "In": return try isIn(arg1(), arg2())
    case "ContainsIC":
      let wanted = try arg2().text.uppercased()
      let value = try arg1()
      return ([JSON](json: value) ?? [value]).contains {
        $0.text.uppercased().contains(wanted)
      }
    default: throw UnreadableQuery(id: predicate["class"].text)
    }
  }

  /// One side of a predicate: a property of the row, or a value. foam3 takes a
  /// value without its Constant too.
  private static func argument(_ argument: JSON, _ object: some FObject) throws
    -> JSON
  {
    switch argument.shortClass {
    case "__Property__": return object.value(of: argument)
    case "Constant", "ArrayConstant": return argument["value"].comparable
    case "", "__Timestamp__": return argument.comparable
    // an enum value
    default:
      guard !argument["ordinal"].isNull else {
        throw UnreadableQuery(id: argument["class"].text)
      }
      return argument.comparable
    }
  }

  /// A list has a value when one of its elements is that value. A text is in
  /// another text when it is a part of it.
  private static func isIn(_ value: JSON, _ values: JSON) -> Bool {
    if let list = [JSON](json: value) {
      let wanted = [JSON](json: values) == nil ? .array([values]) : values
      return list.contains { isIn($0, wanted) }
    }
    if case .string(let whole) = values, case .string(let part) = value {
      return whole.contains(part)
    }
    return ([JSON](json: values) ?? []).contains {
      value.compare($0.comparable) == .orderedSame
    }
  }
}

extension Order {
  /// Which of two rows comes first (foam3's `compare`).
  public func compare(_ a: some FObject, _ b: some FObject) throws
    -> ComparisonResult
  {
    try Self.compare(json, a, b)
  }

  private static func compare(
    _ order: JSON,
    _ a: some FObject,
    _ b: some FObject
  ) throws -> ComparisonResult {
    switch order.shortClass {
    case "__Property__": return a.value(of: order).compare(b.value(of: order))
    case "Desc": return try compare(order["arg1"], b, a)
    case "ThenBy":
      let first = try compare(order["head"], a, b)
      return first == .orderedSame ? try compare(order["tail"], a, b) : first
    default: throw UnreadableQuery(id: order["class"].text)
    }
  }
}

extension PropertyInfo {
  /// The value of a row as a query compares it: with the default where none is
  /// set, and worked out where the model has a function for it.
  func f(_ object: some FObject) -> JSON {
    (known(object)?.inQuery ?? object.instance_.storedValue(of: self) ?? .null)
      .comparable
  }
}

extension FObject {
  static func property(named name: String) -> (any PropertyInfo)? {
    properties.first { $0.name == name }
  }

  /// The value of a property that a query names. One that the class does not
  /// have here can still be in the row.
  fileprivate func value(of property: JSON) -> JSON {
    let name = property["name"].text
    return Self.property(named: name)?.f(self)
      ?? (instance_.values[name] ?? .null).comparable
  }
}

extension JSON {
  /// `Eq` for a foam.mlang.predicate.Eq.
  var shortClass: Substring {
    (String(json: self["class"]) ?? "").split(separator: ".").last ?? ""
  }

  /// A date and an enum have their class with them in a query and not in a row.
  var comparable: JSON {
    if self["class"] == "__Timestamp__" { return self["value"] }
    return self["ordinal"].isNull ? self : self["ordinal"]
  }

  static func < (a: JSON, b: JSON) -> Bool { a.compare(b) == .orderedAscending }

  /// As foam3's SafetyUtil.compare in Java: what is not set comes first, and
  /// capitals come before small letters. A value that is not set is the empty
  /// one of its type.
  func compare(_ other: JSON) -> ComparisonResult {
    if self == other || isUnset && other.isUnset { return .orderedSame }
    if isNull { return .orderedAscending }
    if other.isNull { return .orderedDescending }
    if case .int(let a) = self, case .int(let b) = other {
      return a < b ? .orderedAscending : .orderedDescending
    }
    if isNumber || other.isNumber, let a = number, let b = other.number {
      return a == b
        ? .orderedSame : a < b ? .orderedAscending : .orderedDescending
    }
    if case .array(let a) = self, case .array(let b) = other {
      return Self.compare(a, b)
    }
    let (a, b) = (sortText, other.sortText)
    if a == b { return .orderedSame }
    return a.utf16.lexicographicallyPrecedes(b.utf16)
      ? .orderedAscending : .orderedDescending
  }

  /// The shorter list comes first.
  private static func compare(_ a: [JSON], _ b: [JSON]) -> ComparisonResult {
    if a.count != b.count {
      return a.count < b.count ? .orderedAscending : .orderedDescending
    }
    return zip(a, b).lazy.map { $0.compare($1) }.first { $0 != .orderedSame }
      ?? .orderedSame
  }

  private var isNumber: Bool {
    switch self {
    case .int, .double: true
    default: false
    }
  }

  /// A row has the ordinal of an enum as a text, and a screen asks for a row by
  /// its number as a text.
  private var number: Double? {
    if case .string(let text) = self {
      Double(text)
    } else {
      Double(json: self)
    }
  }

  private var sortText: String {
    switch self {
    case .array, .object: String(decoding: data, as: UTF8.self)
    default: text
    }
  }

  var isUnset: Bool { [.null, "", 0, false, []].contains(self) }

  /// As text: 7 is "7", and what is not set or is not one value is "".
  public var text: String {
    switch self {
    case .string(let text): text
    case .int(let number): String(number)
    case .double(let number): String(number)
    case .bool(let value): String(value)
    default: ""
    }
  }
}
