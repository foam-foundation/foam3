/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// DAOs in memory, by daoKey. It is a Box that answers as a server does, so a
/// `Context(box: MemoryBox(…))` works with no server: for a test, and for a
/// preview of a screen. A person has every permission.
///
/// Each DAO is an `MDAO`. It has the class of its first rows, so a value that
/// is not set reads as the default of the model. Rows that come as JSON have no
/// class here.
public actor MemoryBox: Box {
  private var daos: [String: any DAO] = [:]
  private var listeners:
    [UUID: AsyncThrowingStream<DAOEvent, any Error>.Continuation] = [:]

  public nonisolated let userId: Int?

  /// - userId: who is signed in. Changes can wait for a connection only when
  ///   somebody is.
  public init(_ rows: [String: [any FObject]] = [:], userId: Int? = nil) {
    self.userId = userId
    daos = rows.mapValues { rows in
      rows.first.map { Self.dao(like: $0, rows) } ?? Self.untyped()
    }
  }

  public func send(_ message: RPCMessage) async throws -> JSON {
    if message.service == "auth" {
      return try answerOfAuth(message)
    }
    return try await SkeletonBox(data: dao(message.service)).send(message)
  }

  private func answerOfAuth(_ message: RPCMessage) throws -> JSON {
    if message.name == "getCurrentSubject", let userId {
      return ["user": ["id": .int(userId)]]
    }
    guard message.name == "check" else {
      throw RemoteException(
        id: "",
        message: "auth has no \(message.name) here."
      )
    }
    return true
  }

  public func row(_ daoKey: String, _ key: String) async -> JSON? {
    try? await dao(daoKey).find(key)?.json
  }

  public func count(_ daoKey: String) async -> Int {
    (try? await dao(daoKey).count()) ?? 0
  }

  public func remove(_ daoKey: String, _ key: String) async {
    _ = try? await SkeletonBox(data: dao(daoKey)).send(
      RPCMessage(
        service: daoKey,
        name: "remove_",
        args: [row(daoKey, key) ?? .null],
        isRead: false
      )
    )
  }

  @discardableResult
  public func put(_ daoKey: String, _ row: JSON) async -> JSON {
    let saved = try? await SkeletonBox(data: dao(daoKey)).send(
      RPCMessage(service: daoKey, name: "put_", args: [row], isRead: false)
    )
    return saved ?? row
  }

  public nonisolated func listen(
    to service: String
  ) -> AsyncThrowingStream<DAOEvent, any Error> {
    AsyncThrowingStream { events in
      let id = UUID()
      let work = Task {
        await join(id, events)
        do {
          for try await event in await dao(service).listen() {
            events.yield(event)
          }
        } catch { events.finish(throwing: error) }
      }
      events.onTermination = { _ in
        work.cancel()
        Task { await self.leave(id) }
      }
    }
  }

  private func join(
    _ id: UUID,
    _ events: AsyncThrowingStream<DAOEvent, any Error>.Continuation
  ) { listeners[id] = events }
  private func leave(_ id: UUID) { listeners[id] = nil }

  /// Breaks the connection of every listener.
  public func hangUp(_ error: any Error) {
    for listener in listeners.values { listener.finish(throwing: error) }
    listeners = [:]
  }

  private func dao(_ daoKey: String) -> any DAO {
    if let dao = daos[daoKey] { return dao }
    let dao = Self.untyped()
    daos[daoKey] = dao
    return dao
  }

  private static func untyped() -> any DAO { NewRowDAO<UntypedRow>([]) }
  private static func dao<Of: FObject>(like _: Of, _ rows: [any FObject])
    -> any DAO
  {
    NewRowDAO<Of>(rows.compactMap { Of(json: $0.json) })
  }
}

/// Gives a new row with no id one, as on the server: the next number, or a
/// random text where the ids of the DAO are texts. A junction has its two ends
/// for an id.
private struct NewRowDAO<Of: FObject>: ProxyDAO {
  var delegate: any DAO<Of>
  private let numbers: SequenceNumberDAO<Of>
  private let texts: GUIDDAO<Of>

  init(_ rows: [Of]) {
    let rows = MDAO(rows)
    delegate = rows
    numbers = SequenceNumberDAO(delegate: rows)
    texts = GUIDDAO(delegate: rows)
  }

  func put(_ object: Of) async throws -> Of {
    if !object.json["sourceId"].isNull { return try await delegate.put(object) }
    let first = try await delegate.limit(1).select().first
    return try await first.flatMap { String(json: $0[Of.untypedID]) } == nil
      ? numbers.put(object) : texts.put(object)
  }
}

/// A row of a class that this app has no model for: only what is in it.
struct UntypedRow: FObject {
  static let classInfo = ClassInfo(
    id: "foam.lang.FObject",
    label: "Row",
    instances: ["foam.lang.FObject"]
  )
  static let properties: [any PropertyInfo] = []
  var instance_: Instance

  init(instance_: Instance) { self.instance_ = instance_ }
  init?(json: JSON) {
    guard case .object(let values) = json else { return nil }
    instance_ = Instance(cls: "", values: values)
  }

  /// With its class only when it came with one.
  var json: JSON { .object(instance_.values) }
}
