/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// The client of a DAO on the server (foam3's foam.dao.ClientDAO). It sends
/// each call through the box.
public struct ClientDAO<Of: FObject>: DAO {
  let daoKey: String
  let box: any Box

  public init(daoKey: String, box: any Box) {
    self.daoKey = daoKey
    self.box = box
  }

  public var live: any DAO<Of> { ClientDAO(daoKey: daoKey, box: box.live) }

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

  /// The server fills the sink. A sink of the app, which the server does not
  /// have, gets the rows here.
  public func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws -> S where S.Of == Of {
    var sink = sink
    let query = Self.query(skip, limit, order, predicate)
    if let json = sink.json {
      sink.read(try await send("select_", [json] + query, isRead: true))
      return sink
    }
    var rows = ArraySink<Of>()
    rows.read(
      try await send(
        "select_",
        [["class": "foam.dao.ArraySink"]] + query,
        isRead: true
      )
    )
    for row in rows.array { sink.put(row) }
    return sink
  }

  public func removeAll_(
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws {
    _ = try await send(
      "removeAll_",
      Self.query(skip, limit, order, predicate),
      isRead: false
    )
  }

  public func listen() -> AsyncThrowingStream<DAOEvent, any Error> {
    box.listen(to: daoKey)
  }

  @discardableResult
  public func cmd(_ command: JSON) async throws -> JSON {
    try await send("cmd_", [command], isRead: false)
  }

  private static func query(
    _ skip: Int,
    _ limit: Int,
    _ order: Order?,
    _ predicate: Predicate?
  ) -> [JSON] {
    [
      .int(skip), .int(limit), order?.json ?? .null, predicate?.json ?? .null
    ]
  }

  private func send(_ method: String, _ args: [JSON], isRead: Bool) async throws
    -> JSON
  {
    try await box.send(
      RPCMessage(service: daoKey, name: method, args: args, isRead: isRead)
    )
  }
}
