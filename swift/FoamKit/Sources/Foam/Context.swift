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
  public let models: [String: any FObject.Type]

  public init(box: any Box, models: [String: any FObject.Type] = [:]) {
    self.box = box
    self.models = models
  }

  /// The same DAOs with no cached answers. A write that starts from a row reads
  /// the row here.
  public var live: Context { Context(box: box.live, models: models) }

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

  public func dao<Of>(_ daoKey: String) -> DAO<Of> {
    DAO(daoKey: daoKey, box: box)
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
