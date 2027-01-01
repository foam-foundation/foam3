/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// Takes the rows of a query one by one (foam3's foam.dao.Sink). The same sink
/// works on both sides: an `MDAO` puts the rows into it here, and a `ClientDAO`
/// sends it as JSON and reads into it what the server put there.
public protocol Sink<Of>: Sendable {
  associatedtype Of: FObject
  mutating func put(_ object: Of)
  /// The sink as the server gets it, and with what is in it as the server
  /// sends it back. nil for a sink that the server does not have.
  var json: JSON? { get }
  /// Takes over what is in a sink that came back from the server.
  mutating func read(_ json: JSON)
}

extension Sink {
  public var json: JSON? { nil }
  public mutating func read(_: JSON) {}
}

/// The sink as JSON. foam3 leaves out a property with no value.
private func json(_ cls: String, _ fields: [String: JSON]) -> JSON {
  var fields = fields.filter { !$0.value.isNull }
  fields["class"] = .string(cls)
  return .object(fields)
}

/// The rows themselves (foam3's foam.dao.ArraySink).
public struct ArraySink<Of: FObject>: Sink {
  public private(set) var array: [Of] = []

  public init() {}

  public mutating func put(_ object: Of) { array.append(object) }
  public var json: JSON? {
    Foam.json(
      "foam.dao.ArraySink",
      ["array": array.isEmpty ? .null : array.json]
    )
  }

  public mutating func read(_ json: JSON) {
    array = [Of](json: json["array"]) ?? []
  }
}

/// How many rows there are (foam3's foam.mlang.sink.Count).
public struct Count<Of: FObject>: Sink {
  public private(set) var value = 0

  public init() {}

  public mutating func put(_: Of) { value += 1 }
  // `v` is the short name of `value`, and foam3 writes the short names
  public var json: JSON? {
    Foam.json("foam.mlang.sink.Count", ["v": .int(value)])
  }

  public mutating func read(_ json: JSON) { value = Int(json: json["v"]) ?? 0 }
}

/// All values of a property together (foam3's foam.mlang.sink.Sum).
public struct Sum<Of: FObject>: Sink {
  let arg1: any PropertyInfo
  public private(set) var value = 0.0

  public init(_ property: any PropertyInfo) { arg1 = property }

  public mutating func put(_ object: Of) {
    value += Double(json: arg1.f(object)) ?? 0
  }

  public var json: JSON? {
    Foam.json(
      "foam.mlang.sink.Sum",
      ["arg1": arg1.json, "value": .double(value)]
    )
  }

  public mutating func read(_ json: JSON) {
    value = Double(json: json["value"]) ?? 0
  }
}

/// The mean of the values of a property (foam3's foam.mlang.sink.Average).
public struct Average<Of: FObject>: Sink {
  let arg1: any PropertyInfo
  public private(set) var value = 0.0
  public private(set) var count = 0

  public init(_ property: any PropertyInfo) { arg1 = property }

  public mutating func put(_ object: Of) {
    let new = Double(json: arg1.f(object)) ?? 0
    count += 1
    value += (new - value) / Double(count)
  }

  public var json: JSON? {
    Foam.json(
      "foam.mlang.sink.Average",
      ["arg1": arg1.json, "value": .double(value), "count": .int(count)]
    )
  }

  public mutating func read(_ json: JSON) {
    value = Double(json: json["value"]) ?? 0
    count = Int(json: json["count"]) ?? 0
  }
}

/// The least value of a property (foam3's foam.mlang.sink.Min).
public struct Min<Of: FObject, Value: FoamValue>: Sink {
  let arg1: any PropertyInfo
  /// nil when no row has a value.
  public private(set) var value: Value?

  public init(_ property: Property<Value>) { arg1 = property }
  public init(_ property: Property<Value?>) { arg1 = property }
  init(arg1: any PropertyInfo) { self.arg1 = arg1 }

  public mutating func put(_ object: Of) {
    let new = arg1.f(object)
    if !new.isNull, value.map({ new < $0.inQuery.comparable }) ?? true {
      value = Value(json: new)
    }
  }

  public var json: JSON? {
    Foam.json(
      "foam.mlang.sink.Min",
      ["arg1": arg1.json, "value": value.inQuery]
    )
  }

  public mutating func read(_ json: JSON) {
    value = Value?(json: json["value"]) ?? nil
  }
}

/// The greatest value of a property (foam3's foam.mlang.sink.Max).
public struct Max<Of: FObject, Value: FoamValue>: Sink {
  let arg1: any PropertyInfo
  /// nil when no row has a value.
  public private(set) var value: Value?

  public init(_ property: Property<Value>) { arg1 = property }
  public init(_ property: Property<Value?>) { arg1 = property }
  init(arg1: any PropertyInfo) { self.arg1 = arg1 }

  public mutating func put(_ object: Of) {
    let new = arg1.f(object)
    if !new.isNull, value.map({ $0.inQuery.comparable < new }) ?? true {
      value = Value(json: new)
    }
  }

  public var json: JSON? {
    Foam.json(
      "foam.mlang.sink.Max",
      ["arg1": arg1.json, "value": value.inQuery]
    )
  }

  public mutating func read(_ json: JSON) {
    value = Value?(json: json["value"]) ?? nil
  }
}

/// A sink for each value of a property (foam3's foam.mlang.sink.GroupBy):
/// `GroupBy(Barn.TOWN, Sum(Barn.STALLS))`. A list puts the row in the group of
/// each of its values.
public struct GroupBy<S: Sink>: Sink {
  public typealias Of = S.Of
  let arg1: any PropertyInfo
  let arg2: S
  /// By the value as Java writes it: an enum by its name, a number by its
  /// digits, and "" for no value.
  public private(set) var groups: [String: S] = [:]

  public init(_ property: any PropertyInfo, _ sink: S) {
    arg1 = property
    arg2 = sink
  }

  public mutating func put(_ object: Of) {
    for key in arg1.groupKeys(object) {
      var group = groups[key] ?? arg2
      group.put(object)
      groups[key] = group
    }
  }

  public var json: JSON? {
    guard let sink = arg2.json else { return nil }
    return Foam.json(
      "foam.mlang.sink.GroupBy",
      [
        "arg1": arg1.json, "arg2": sink,
        "groups": groups.isEmpty
          ? .null : .object(groups.compactMapValues(\.json))
      ]
    )
  }

  public mutating func read(_ json: JSON) {
    guard case .object(let filled) = json["groups"] else {
      groups = [:]
      return
    }
    groups = filled.mapValues {
      var group = arg2
      group.read($0)
      return group
    }
  }
}

extension PropertyInfo {
  fileprivate func groupKeys(_ object: some FObject) -> [String] {
    let value = known(object)
    if let value = value as? any FoamEnum { return ["\(value)"] }
    if let list = value as? [any FoamEnum] { return list.map { "\($0)" } }
    let json = f(object)
    return ([JSON](json: json) ?? [json]).map(\.text)
  }
}
