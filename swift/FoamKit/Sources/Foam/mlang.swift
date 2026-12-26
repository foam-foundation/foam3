/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// A condition that the server checks for each row (foam.mlang.predicate).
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
  -> Predicate {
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
