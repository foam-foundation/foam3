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

/// The client of a DAO on the server. `where`, `orderBy`, `skip` and `limit`
/// give a narrower DAO of the same type, so a query is built up and nothing is
/// read before `select`, `count` or `groupCount`.
public struct DAO<Of: FObject>: Sendable {
  let daoKey: String
  let box: any Box
  private var predicate: Predicate?
  private var order: Order?
  private var skipped = 0
  private var limited = Int.max

  public init(daoKey: String, box: any Box) {
    self.daoKey = daoKey
    self.box = box
  }

  public func find(_ id: some FoamValue) async throws -> Of? {
    Of(json: try await send("find_", [id.json], isRead: true))
  }

  @discardableResult
  public func put(_ object: Of) async throws -> Of {
    // a DAO that answers nothing saved the row as it was sent
    Of(json: try await send("put_", [object.json], isRead: false)) ?? object
  }

  public func remove(_ object: Of) async throws {
    _ = try await send("remove_", [object.json], isRead: false)
  }

  public func `where`(_ predicate: Predicate) -> Self {
    with {
      $0.predicate = self.predicate.map { AND($0, predicate) } ?? predicate
    }
  }

  public func orderBy(_ order: Order) -> Self { with { $0.order = order } }
  public func orderBy<Value>(_ property: Property<Value>) -> Self {
    orderBy(ASC(property))
  }

  public func skip(_ count: Int) -> Self { with { $0.skipped = count } }
  public func limit(_ count: Int) -> Self { with { $0.limited = count } }

  public func select() async throws -> [Of] {
    // foam3 leaves the array out when it is empty
    [Of](json: try await select(into: ["class": "foam.dao.ArraySink"])["array"])
      ?? []
  }

  public func count() async throws -> Int {
    Int(json: try await select(into: Self.count)["v"]) ?? 0
  }

  /// How many rows there are for each value of a property.
  public func groupCount<Value>(_ property: Property<Value>) async throws
    -> [String: Int]
  {
    try await group(by: property, into: Self.count).compactMapValues {
      Int(json: $0["v"])
    }
  }

  /// The changes of the whole DAO as they happen, whatever the query is: read
  /// again after `.reset`. The stream ends with an error when the connection
  /// breaks.
  public func listen() -> AsyncThrowingStream<DAOEvent, any Error> {
    box.listen(to: daoKey)
  }

  private func group<Value>(by property: Property<Value>, into sink: JSON)
    async throws -> [String: JSON]
  {
    let answer = try await select(into: [
      "class": "foam.mlang.sink.GroupBy", "arg1": property.json, "arg2": sink
    ])
    if case .object(let groups) = answer["groups"] {
      return groups
    } else {
      return [:]
    }
  }

  private static var count: JSON { ["class": "foam.mlang.sink.Count"] }

  private func select(into sink: JSON) async throws -> JSON {
    try await send(
      "select_",
      [
        sink, .int(skipped), .int(limited), order?.json ?? .null,
        predicate?.json ?? .null
      ],
      isRead: true
    )
  }

  private func send(_ method: String, _ args: [JSON], isRead: Bool) async throws
    -> JSON
  {
    try await box.send(
      RPCMessage(service: daoKey, name: method, args: args, isRead: isRead)
    )
  }

  private func with(_ change: (inout Self) -> Void) -> Self {
    var copy = self
    change(&copy)
    return copy
  }
}
