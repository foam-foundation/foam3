/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// A type that a FOAM property can have: it can be read from JSON and written
/// back.
public protocol FoamValue: Hashable, Sendable {
  init?(json: JSON)
  var json: JSON { get }
  /// The value inside a query. There the server has no property to take the
  /// type from, so some types carry their class.
  var inQuery: JSON { get }
  /// The value as a model function in JavaScript gets it, with the class of
  /// every date and enum in it.
  var inModelFunction: JSON { get }
  /// Whether two stored values are the same value of this type. Their texts can
  /// differ: a server writes `1.0` for `1`, and may leave a default out of a
  /// nested record.
  static func areSame(_ a: JSON, _ b: JSON) -> Bool
}

extension FoamValue {
  public static func areSame(_ a: JSON, _ b: JSON) -> Bool {
    if a == b { return true }
    // two values that this app cannot read are not the same because of that
    guard let a = Self(json: a), let b = Self(json: b) else { return false }
    return a == b
  }

  public var inQuery: JSON { json }
  public var inModelFunction: JSON { inQuery }
}

extension JSON: FoamValue {
  public init?(json: JSON) { self = json }
  public var json: JSON { self }

  public static func areSame(_ a: JSON, _ b: JSON) -> Bool {
    switch (a, b) {
    case (.array(let a), .array(let b)):
      return a.count == b.count && zip(a, b).allSatisfy(areSame)
    case (.object(let a), .object(let b)):
      return Set(a.keys).union(b.keys).allSatisfy {
        areSame(a[$0] ?? .null, b[$0] ?? .null)
      }
    default:
      if a == b { return true }
      guard let a = Double(json: a), let b = Double(json: b) else {
        return false
      }
      return a == b
    }
  }
}

extension String: FoamValue {
  public init?(json: JSON) {
    if case .string(let value) = json { self = value } else { return nil }
  }

  public var json: JSON { .string(self) }
}

extension Bool: FoamValue {
  public init?(json: JSON) {
    if case .bool(let value) = json { self = value } else { return nil }
  }

  public var json: JSON { .bool(self) }
}

extension Int: FoamValue {
  public init?(json: JSON) {
    switch json {
    case .int(let value): self = value
    case .double(let value):
      guard let whole = Int(exactly: value) else { return nil }; self = whole
    case .string(let text):
      guard let value = Int(text) else { return nil }; self = value
    default: return nil
    }
  }

  public var json: JSON { .int(self) }
}

extension Double: FoamValue {
  public init?(json: JSON) {
    switch json {
    case .int(let value): self = Double(value)
    case .double(let value): self = value
    default: return nil
    }
  }

  public var json: JSON { .double(self) }
}

/// A DateTime travels as milliseconds since 1970. Outside a property, as in a
/// query or a sink, it carries its class.
extension Date: FoamValue {
  public init?(json: JSON) {
    guard let milliseconds = Double(json: json) ?? Double(json: json["value"])
    else { return nil }
    self.init(timeIntervalSince1970: milliseconds / 1000)
  }

  public var json: JSON { .int(Int((timeIntervalSince1970 * 1000).rounded())) }
  public var inQuery: JSON { ["class": "__Timestamp__", "value": json] }
}

extension Array: FoamValue where Element: FoamValue {
  public init?(json: JSON) {
    guard case .array(let list) = json else { return nil }
    self = list.compactMap(Element.init(json:))
  }

  public static func areSame(_ a: JSON, _ b: JSON) -> Bool {
    guard case .array(let a) = a, case .array(let b) = b else { return a == b }
    return a.count == b.count && zip(a, b).allSatisfy(Element.areSame)
  }

  public var json: JSON { .array(map(\.json)) }
  public var inModelFunction: JSON { .array(map(\.inModelFunction)) }
}

extension Optional: FoamValue where Wrapped: FoamValue {
  public init?(json: JSON) {
    if json.isNull {
      self = .none
    } else if let value = Wrapped(json: json) {
      self = value
    } else {
      return nil
    }
  }

  public static func areSame(_ a: JSON, _ b: JSON) -> Bool {
    a.isNull || b.isNull ? a == b : Wrapped.areSame(a, b)
  }

  public var json: JSON { self?.json ?? .null }
  public var inQuery: JSON { self?.inQuery ?? .null }
  public var inModelFunction: JSON { self?.inModelFunction ?? .null }
}

/// A foam.ENUM. It travels as its ordinal in a string.
public protocol FoamEnum: FoamValue, RawRepresentable, CaseIterable
where RawValue == Int {
  static var id: String { get }
  var label: String { get }
}

extension FoamEnum {
  public init?(json: JSON) {
    // the answer of a model function has the class as well, or it is only the
    // name of the value, which foam3's Enum property takes too
    if let ordinal = Int(json: json) ?? Int(json: json["ordinal"]) {
      self.init(rawValue: ordinal)
    } else if let named = Self.allCases.first(where: {
      json == .string("\($0)")
    }) {
      self = named
    } else {
      return nil
    }
  }

  public var json: JSON { .string(String(rawValue)) }
  public var inQuery: JSON {
    ["class": .string(Self.id), "ordinal": .int(rawValue)]
  }
}
