/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// Where a screen finds the DAOs and services, as `x` in foam3. The generated
/// models add one name for each.
public struct Context: Sendable {
  public let box: any Box
  /// The class of the rows in each DAO that the app has a model for, by daoKey.
  /// The generator writes the list.
  public private(set) var models: [String: any FObject.Type]
  /// The DAOs that the app put in place of those of the server, by daoKey.
  private var daos: [String: any DAO] = [:]
  /// Where the DAOs of this person have their files on the phone. An app that
  /// signs the person out calls its `clear`, and makes a new context for the
  /// next one.
  public let storage: FileSystemStorage

  public init(
    box: any Box,
    models: [String: any FObject.Type] = [:],
    storage: FileSystemStorage = FileSystemStorage()
  ) {
    self.box = box
    self.models = models
    self.storage = storage
  }

  /// The same DAOs with no cached answers, and with what the app put around
  /// them. A write that starts from a row reads the row here.
  public var live: Context {
    var live = Context(box: box.live, models: models, storage: storage)
    live.daos = daos.mapValues { $0.live }
    return live
  }

  /// This context with another DAO under a daoKey. Every screen, reference and
  /// relationship that asks for the daoKey gets it:
  /// `x.with("barnDAO", OnlyNamedBarns(delegate: x.barnDAO))`.
  public func with<Placed: DAO>(_ daoKey: String, _ dao: Placed) -> Context {
    var x = self
    x.daos[daoKey] = dao
    if x.models[daoKey] == nil { x.models[daoKey] = Placed.Of.self }
    return x
  }

  /// Reads again every DAO that the phone has a copy of. An app calls it when
  /// it opens and when the connection is back. A DAO that gives no answer keeps
  /// its copy.
  public func refresh() async {
    await withTaskGroup { group in
      for dao in daos.values { group.addTask { try? await dao.refresh() } }
    }
  }

  /// Whether this person has a permission, such as `barn.create`.
  public func check(_ permission: String) async throws -> Bool {
    Bool(
      json: try await box.send(
        RPCMessage(
          service: "auth",
          name: "check",
          args: [.string(permission)],
          isRead: true
        )
      )
    ) ?? false
  }

  /// The DAO under a daoKey: the one that the app put there, or the server's.
  public func dao<Of: FObject>(_ daoKey: String) -> any DAO<Of> {
    guard let placed = daos[daoKey] else {
      return ClientDAO(daoKey: daoKey, box: box)
    }
    return placed as? any DAO<Of> ?? adapted(placed, to: Of.self)
  }
}

/// The client of a served foam.INTERFACE. The generated services add its
/// methods.
public protocol ServiceClient: Sendable {
  static var name: String { get }
  var box: any Box { get }
}

extension ServiceClient {
  public func call<Value: FoamValue>(
    _ method: String,
    _ args: [JSON],
    isRead: Bool
  ) async throws -> Value? {
    Value(
      json: try await box.send(
        RPCMessage(service: Self.name, name: method, args: args, isRead: isRead)
      )
    )
  }
}
