/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// Gives each message to a DAO as a call, and answers what the call gave
/// (foam3's foam.box.SkeletonBox): the other end of a `ClientDAO`.
struct SkeletonBox: Box {
  let data: any DAO

  func send(_ message: RPCMessage) async throws -> JSON {
    do { return try await Self.call(message, on: data) } catch let unreadable
      as UnreadableQuery
    {
      throw RemoteException(
        id: "",
        message:
          "\(message.service) cannot read \(unreadable.id) in this query."
      )
    }
  }

  func listen(to _: String) -> AsyncThrowingStream<DAOEvent, any Error> {
    data.listen()
  }

  private static func call<Data: DAO>(_ message: RPCMessage, on dao: Data)
    async throws -> JSON
  {
    let arg = { (place: Int) in
      message.args.indices.contains(place) ? message.args[place] : .null
    }
    let order = { arg($0).isNull ? nil : Order(json: arg($0)) }
    let predicate = { arg($0).isNull ? nil : Predicate(json: arg($0)) }
    switch message.name {
    case "find_": return try await dao.find(arg(0))?.json ?? .null
    case "put_":
      guard let row = Data.Of(json: arg(0)) else { return .null }
      return try await dao.put(row).json
    case "remove_":
      if let row = Data.Of(json: arg(0)) { try await dao.remove(row) }
      return .null
    case "select_":
      return try await fill(
        sink(arg(0), Data.Of.self),
        from: dao,
        skip: Int(json: arg(1)) ?? 0,
        limit: Int(json: arg(2)) ?? .max,
        order: order(3),
        predicate: predicate(4)
      )
    case "removeAll_":
      try await dao.removeAll_(
        skip: Int(json: arg(0)) ?? 0,
        limit: Int(json: arg(1)) ?? .max,
        order: order(2),
        predicate: predicate(3)
      )
      return .null
    case "cmd_": return try await dao.cmd(arg(0))
    default:
      throw RemoteException(
        id: "",
        message: "\(message.service) has no \(message.name) here."
      )
    }
  }

  private static func fill<Data: DAO, S: Sink>(
    _ sink: S,
    from dao: Data,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws -> JSON where S.Of == Data.Of {
    try await dao.select_(
      sink,
      skip: skip,
      limit: limit,
      order: order,
      predicate: predicate
    ).json ?? .null
  }

  private static func sink<Of: FObject>(_ json: JSON, _ of: Of.Type) throws
    -> any Sink<Of>
  {
    let arg1 =
      Of.property(named: json["arg1"]["name"].text)
      ?? Property<JSON>(
        json["arg1"]["name"].text,
        of: Of.classInfo,
        value: .null
      )
    switch json.shortClass {
    case "", "ArraySink": return ArraySink<Of>()
    case "Count": return Count<Of>()
    case "Sum": return Sum<Of>(arg1)
    case "Average": return Average<Of>(arg1)
    case "Min": return Min<Of, JSON>(arg1: arg1)
    case "Max": return Max<Of, JSON>(arg1: arg1)
    case "GroupBy": return group(by: arg1, into: try sink(json["arg2"], of))
    default: throw UnreadableQuery(id: json["class"].text)
    }
  }

  private static func group<S: Sink>(by arg1: any PropertyInfo, into sink: S)
    -> any Sink<S.Of>
  {
    GroupBy(arg1, sink)
  }
}
