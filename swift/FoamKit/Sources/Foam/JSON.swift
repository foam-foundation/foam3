/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// What travels between the phone and the server, and what an FObject keeps.
public enum JSON: Hashable, Sendable {
  case null
  case bool(Bool)
  case int(Int)
  case double(Double)
  case string(String)
  case array([JSON])
  case object([String: JSON])

  public init(parsing data: Data) throws {
    self.init(
      any: try JSONSerialization.jsonObject(
        with: data,
        options: .fragmentsAllowed
      )
    )
  }

  /// Its text, always the same for the same value. `class` comes first in every
  /// object: foam3 on the server picks the class to fill by the first key, and
  /// drops an object that starts with another one.
  public var data: Data {
    var text = ""
    write(to: &text)
    return Data(text.utf8)
  }

  /// A field of an object; null for anything else, so a path through missing
  /// fields reads as null.
  public subscript(key: String) -> JSON {
    if case .object(let fields) = self { fields[key] ?? .null } else { .null }
  }

  public var isNull: Bool { self == .null }

  private init(any: Any) {
    switch any {
    case let text as String: self = .string(text)
    case let number as NSNumber:
      if CFGetTypeID(number) == CFBooleanGetTypeID() {
        self = .bool(number.boolValue)
      } else if CFNumberIsFloatType(number) {
        self = .double(number.doubleValue)
      } else {
        self = .int(number.intValue)
      }
    case let list as [Any]: self = .array(list.map(JSON.init(any:)))
    case let fields as [String: Any]:
      self = .object(fields.mapValues(JSON.init(any:)))
    default: self = .null
    }
  }

  private func write(to text: inout String) {
    switch self {
    case .null: text += "null"
    case .bool(let value): text += value ? "true" : "false"
    case .int(let value): text += String(value)
    // JSON cannot write a number that is not finite
    case .double(let value): text += value.isFinite ? String(value) : "null"
    case .string(let value): Self.write(value, to: &text)
    case .array(let list):
      text += "["
      for (place, item) in list.enumerated() {
        if place > 0 { text += "," }
        item.write(to: &text)
      }
      text += "]"
    case .object(let fields):
      text += "{"
      let names =
        (fields["class"] == nil ? [] : ["class"])
        + fields.keys.filter { $0 != "class" }.sorted()
      for (place, name) in names.enumerated() {
        if place > 0 { text += "," }
        Self.write(name, to: &text)
        text += ":"
        fields[name]?.write(to: &text)
      }
      text += "}"
    }
  }

  private static func write(_ string: String, to text: inout String) {
    text += "\""
    for letter in string.unicodeScalars {
      switch letter {
      case "\"": text += "\\\""
      case "\\": text += "\\\\"
      case "\n": text += "\\n"
      case "\r": text += "\\r"
      case "\t": text += "\\t"
      case _ where letter.value < 0x20:
        text += String(format: "\\u%04x", letter.value)
      default: text.unicodeScalars.append(letter)
      }
    }
    text += "\""
  }
}

extension JSON: ExpressibleByStringLiteral, ExpressibleByIntegerLiteral,
  ExpressibleByBooleanLiteral, ExpressibleByArrayLiteral,
  ExpressibleByDictionaryLiteral
{
  public init(stringLiteral value: String) { self = .string(value) }
  public init(integerLiteral value: Int) { self = .int(value) }
  public init(booleanLiteral value: Bool) { self = .bool(value) }
  public init(arrayLiteral elements: JSON...) { self = .array(elements) }
  public init(dictionaryLiteral elements: (String, JSON)...) {
    self = .object(Dictionary(elements) { _, last in last })
  }
}
