/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// DAOs in memory, by daoKey. It is a Box that answers as a server does, so a
/// `Context(box: MemoryBox(…))` works with no server: for a test, and for a
/// preview of a screen. It has no users, so a person has every permission.
public actor MemoryBox: Box {
  private var daos: [String: [String: JSON]] = [:]
  /// The highest number that was given to a new row, by daoKey.
  private var numbers: [String: Int] = [:]
  private var listeners:
    [UUID: (
      daoKey: String,
      events: AsyncThrowingStream<DAOEvent, any Error>.Continuation
    )] = [:]

  public init(_ rows: [String: [any FObject]] = [:]) {
    daos = rows.mapValues {
      Dictionary($0.map { (Self.key($0.json), $0.json) }) { _, last in last }
    }
  }

  public func send(_ message: RPCMessage) async throws -> JSON {
    let args = message.args
    if message.service == "auth", message.name == "check" { return true }
    switch message.name {
    case "find_": return row(message.service, args[0].text) ?? .null
    case "put_":
      return put(message.service, identified(message.service, args[0]))
    case "remove_": remove(message.service, Self.key(args[0])); return .null
    case "select_":
      return try select(
        message.service,
        into: args[0],
        skip: Int(json: args[1]) ?? 0,
        limit: Int(json: args[2]) ?? .max,
        order: args[3],
        predicate: args[4]
      )
    default:
      throw RemoteException(
        id: "",
        message: "\(message.service) has no \(message.name) here."
      )
    }
  }

  public func row(_ daoKey: String, _ key: String) -> JSON? {
    daos[daoKey]?[key]
  }

  public func count(_ daoKey: String) -> Int { daos[daoKey]?.count ?? 0 }
  public func remove(_ daoKey: String, _ key: String) {
    if let row = daos[daoKey]?.removeValue(forKey: key) {
      tell(daoKey, .remove(row))
    }
  }

  public nonisolated func listen(
    to service: String
  ) -> AsyncThrowingStream<DAOEvent, any Error> {
    AsyncThrowingStream { events in
      let id = UUID()
      events.onTermination = { _ in Task { await self.leave(id) } }
      Task { await self.join(id, service, events) }
    }
  }

  private func join(
    _ id: UUID,
    _ daoKey: String,
    _ events: AsyncThrowingStream<DAOEvent, any Error>.Continuation
  ) {
    listeners[id] = (daoKey, events)
    events.yield(.reset)
  }

  private func leave(_ id: UUID) { listeners[id] = nil }
  private func tell(_ daoKey: String, _ event: DAOEvent) {
    for listener in listeners.values where listener.daoKey == daoKey {
      listener.events.yield(event)
    }
  }

  /// Breaks the connection of every listener.
  public func hangUp(_ error: any Error) {
    for listener in listeners.values { listener.events.finish(throwing: error) }
    listeners = [:]
  }

  /// A new row with no id gets one, as on the server: the next number, or a
  /// random text where the ids of the DAO are texts. A junction has its two
  /// ends for an id.
  private func identified(_ daoKey: String, _ row: JSON) -> JSON {
    guard case .object(var fields) = row, row["id"].isUnset,
      row["sourceId"].isNull
    else { return row }
    let ids = (daos[daoKey] ?? [:]).values.map { $0["id"] }
    if ids.contains(where: { String(json: $0) != nil }) {
      fields["id"] = .string(randomGUID())
    } else {
      let next =
        max(numbers[daoKey] ?? 0, ids.compactMap(Int.init(json:)).max() ?? 0)
        + 1
      numbers[daoKey] = next
      fields["id"] = .int(next)
    }
    return .object(fields)
  }

  @discardableResult public func put(_ daoKey: String, _ row: JSON) -> JSON {
    daos[daoKey, default: [:]][Self.key(row)] = row
    tell(daoKey, .put(row))
    return row
  }

  /// A junction has no id of its own: its two ends are its id.
  public static func key(_ row: JSON) -> String {
    row["id"].isNull
      ? row["sourceId"].text + "-" + row["targetId"].text : row["id"].text
  }

  private func select(
    _ daoKey: String,
    into sink: JSON,
    skip: Int,
    limit: Int,
    order: JSON,
    predicate: JSON
  ) throws -> JSON {
    let all = (daos[daoKey] ?? [:]).sorted { $0.key < $1.key }.map(\.value)
    let found: [JSON]
    do { found = try all.filter { try Predicate.holds(predicate, for: $0) } }
    catch is Predicate.Unreadable {
      throw RemoteException(
        id: "",
        message: "MemoryBox cannot read this predicate."
      )
    }
    let sorted =
      order.isNull ? found : found.sorted { Order.isAscending(order, $0, $1) }
    return Self.fill(sink, with: Array(sorted.dropFirst(skip).prefix(limit)))
  }

  private static func fill(_ sink: JSON, with rows: [JSON]) -> JSON {
    switch sink["class"] {
    case "foam.mlang.sink.Count": ["v": .int(rows.count)]
    case "foam.mlang.sink.GroupBy":
      [
        "groups": .object(
          Dictionary(grouping: rows) { $0.value(of: sink["arg1"]).text }
            .mapValues { fill(sink["arg2"], with: $0) }
        )
      ]
    default: ["class": "foam.dao.ArraySink", "array": .array(rows)]
    }
  }
}

extension Predicate {
  /// The server has more predicates than this box knows. One that it cannot
  /// read is a fault, and not a reason to show every row.
  struct Unreadable: Error {}

  /// What the server does with a predicate: foam3's `f`.
  static func holds(_ predicate: JSON, for row: JSON) throws -> Bool {
    guard !predicate.isNull else { return true }
    guard case .object = predicate else { throw Unreadable() }
    let holds = { try Self.holds($0, for: row) }
    let parts = { [JSON](json: predicate["args"]) ?? [] }
    let first = { try argument(predicate["arg1"], of: row) }
    let second = { try argument(predicate["arg2"], of: row) }
    switch String(json: predicate["class"])?.split(separator: ".").last {
    case "True": return true
    case "False": return false
    case "And": return try parts().allSatisfy(holds)
    case "Or": return try parts().contains(where: holds)
    case "Not": return try !holds(predicate["arg1"])
    case "Has": return try !first().isUnset
    case "Eq": return try first().isSame(as: second())
    case "Neq": return try !first().isSame(as: second())
    case "Lt": return try first().isBefore(second())
    case "Lte": return try !second().isBefore(first())
    case "Gt": return try second().isBefore(first())
    case "Gte": return try !first().isBefore(second())
    case "In":
      let value = try first()
      return try ([JSON](json: second()) ?? []).contains {
        value.isSame(as: $0.comparable)
      }
    case "ContainsIC":
      let value = try first(), wanted = try second().text.uppercased()
      return ([JSON](json: value) ?? [value]).contains {
        $0.text.uppercased().contains(wanted)
      }
    default: throw Unreadable()
    }
  }

  /// One side of a predicate: a property of the row, or a value. foam3 takes a
  /// value without its Constant too.
  private static func argument(_ argument: JSON, of row: JSON) throws -> JSON {
    let cls = String(json: argument["class"])?.split(separator: ".").last
    switch cls {
    case "__Property__": return row.value(of: argument)
    case "Constant", "ArrayConstant": return argument["value"].comparable
    case nil, "__Timestamp__": return argument.comparable
    // an enum value
    default:
      guard !argument["ordinal"].isNull else { throw Unreadable() }
      return argument.comparable
    }
  }
}

extension Order {
  static func isAscending(_ order: JSON, _ a: JSON, _ b: JSON) -> Bool {
    order["class"] == "foam.mlang.order.Desc"
      ? isAscending(order["arg1"], b, a)
      : JSON.isAscending(a.value(of: order), b.value(of: order))
  }
}

extension JSON {
  /// The value of a property in this row, as a query compares it.
  fileprivate func value(of property: JSON) -> JSON {
    self[property["name"].text].comparable
  }

  /// A date and an enum have their class with them in a query and not in a row.
  fileprivate var comparable: JSON {
    self["class"] == "__Timestamp__"
      ? self["value"]
      : self["ordinal"].isNull ? self : .string(self["ordinal"].text)
  }

  /// A value that is not set is the empty one of its type.
  fileprivate func isSame(as other: JSON) -> Bool {
    self == other || isUnset && other.isUnset
  }

  fileprivate var isUnset: Bool { [.null, "", 0, false, []].contains(self) }

  /// As foam3's SafetyUtil.compare: what is not set comes first, and capitals
  /// come before small letters.
  fileprivate func isBefore(_ other: JSON) -> Bool {
    if isSame(as: other) { return false }
    if let a = isNull ? 0 : Double(json: self),
      let b = other.isNull ? 0 : Double(json: other)
    {
      return a < b
    }
    return text < other.text
  }

  fileprivate static func isAscending(_ a: JSON, _ b: JSON) -> Bool {
    if let a = Double(json: a), let b = Double(json: b) { return a < b }
    return a.text.localizedStandardCompare(b.text) == .orderedAscending
  }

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
