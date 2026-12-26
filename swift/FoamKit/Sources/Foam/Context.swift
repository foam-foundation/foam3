/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// Where a screen finds the DAOs and services, as `x` in foam3. The generated
/// models add one name for each.
public struct Context: Sendable {
  public private(set) var box: any Box
  /// The class of the rows in each DAO that the app has a model for, by daoKey.
  /// The generator writes the list.
  public private(set) var models: [String: any FObject.Type]
  /// The DAOs that the app put in place of those of the server, by daoKey.
  private var daos: [String: any DAO] = [:]
  /// Where the DAOs of this person have their files on the phone. An app that
  /// signs the person out calls its `clear`, and makes a new context for the
  /// next one.
  public let storage: FileSystemStorage
  /// Sends the changes that wait on the phone. nil when nobody knows who is
  /// signed in.
  let sender: Sender?

  public init(
    box: any Box,
    models: [String: any FObject.Type] = [:],
    storage: FileSystemStorage = FileSystemStorage()
  ) {
    self.box = box
    self.models = models
    self.storage = storage
    if let userId = box.userId {
      storage.belong(
        to: FileSystemStorage.Owner(userId: userId, address: box.address)
      )
      sender = Sender(box: box, userId: userId, storage: storage)
    } else {
      sender = nil
    }
  }

  /// The same DAOs with no cached answers, and with what the app put around
  /// them. A write that starts from a row reads the row here.
  public var live: Context {
    var live = self
    live.box = box.live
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

  /// The changes of this person that the server does not have yet, for all
  /// DAOs with `saf`. A screen can query it and listen to it as to any other
  /// DAO. What a person decides about one is a method of `UnsentChange`.
  public var unsent: any DAO<UnsentChange> {
    ReadOnlyDAO(delegate: sender?.list.rows ?? MDAO())
  }

  /// Sends the changes that wait. FoamUI's screens call it, and an app with
  /// its own screens calls `refresh`. It answers with the error when the
  /// server gave no answer, such as a session that ended: then the changes
  /// wait until the person signs in.
  @discardableResult
  public func sendUnsent() async -> (any Error)? { await sender?.resume() }

  /// Sends the changes that wait, and reads again every DAO that the phone has
  /// a copy of. An app calls it when it opens and when the connection is back.
  /// A DAO that gives no answer keeps its copy. The answer is that of
  /// `sendUnsent`.
  @discardableResult
  public func refresh() async -> (any Error)? {
    async let end = sendUnsent()
    await withTaskGroup { group in
      for dao in daos.values { group.addTask { try? await dao.refresh() } }
    }
    return await end
  }

  /// Fills each copy on the phone that is still empty or can be old. FoamUI's
  /// screens call it when the app opens. So a person who goes to a place with
  /// no connection also finds the rows of a list that they did not open yet.
  public func fillCopies() async {
    await withTaskGroup { group in
      for dao in daos.values where dao.traits.contains(.cache) {
        // every read waits for the copy, so one that wants no rows will do
        group.addTask { _ = try? await dao.limit(0).count() }
      }
    }
  }

  /// Whether this person has a permission, such as `barn.create`. With no
  /// connection, an app whose DAOs work without one gets the last answer.
  public func check(_ permission: String) async throws -> Bool {
    let message = RPCMessage(
      service: "auth",
      name: "check",
      args: [.string(permission)],
      isRead: true
    )
    return Bool(json: try await kept.box.send(message)) ?? false
  }

  /// This context, and the phone also keeps each answer of the server for the
  /// time with no connection, when the app has a DAO that works without one.
  package var kept: Context {
    guard keepsAnswers else { return self }
    let cache = AnswerCache(storage: storage)
    var kept = self
    kept.box = OfflineBox(CachingBox(box, cache: cache), cache: cache)
    return kept
  }

  /// The files are of one person, so somebody has to know who that is.
  private var keepsAnswers: Bool {
    sender != nil
      && daos.values.contains {
        !$0.traits.isDisjoint(with: [.cache, .saf])
      }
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
