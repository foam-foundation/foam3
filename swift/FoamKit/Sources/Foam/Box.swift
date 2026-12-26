/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// One call of a method on a served DAO or service.
public struct RPCMessage: Hashable, Sendable {
  public let service: String
  public let name: String
  /// The arguments after the context, which the server fills in.
  public let args: [JSON]
  /// It changes nothing, so it may be sent twice and its answer may be cached.
  public let isRead: Bool
  /// Who sends it. SessionClientBox puts it on.
  var session: SessionedMessage?

  public init(service: String, name: String, args: [JSON], isRead: Bool) {
    self.service = service
    self.name = name
    self.args = args
    self.isRead = isRead
  }
}

/// foam3's foam.box.SessionedMessage.
struct SessionedMessage: Hashable, Sendable {
  let sessionId: String
  let refreshSession: Bool
}

/// Something that a message can be sent to. A box around another box adds one
/// thing, such as a second try, to every DAO and every service at once. foam3
/// passes a reply box along; in Swift `await` is the reply.
public protocol Box: Sendable {
  func send(_ message: RPCMessage) async throws -> JSON
  /// The way to the server with no cached answers.
  var live: any Box { get }
  /// The changes of a DAO as they happen. The first event is `.reset`.
  func listen(to service: String) -> AsyncThrowingStream<DAOEvent, any Error>
  /// Who is signed in, or nil when nobody is or no box in the chain knows it.
  var userId: Int? { get }
  /// Where the server is, or nil when no box in the chain knows it. What the
  /// phone keeps for one server is not used for another.
  var address: URL? { get }
}

/// Thrown by `listen` when no box in the chain can report changes.
public struct ListenUnsupported: Error {}

extension Box {
  public var live: any Box { self }
  public var userId: Int? { nil }
  public var address: URL? { nil }
  public func listen(
    to service: String
  ) -> AsyncThrowingStream<DAOEvent, any Error> {
    AsyncThrowingStream { $0.finish(throwing: ListenUnsupported()) }
  }
}

/// The server refused the call or failed at it.
public struct RemoteException: LocalizedError, Hashable {
  /// The Java class: `foam.core.auth.AuthenticationException`.
  public let id: String
  public let message: String

  public init(id: String, message: String) {
    self.id = id
    self.message = message
  }

  /// `AuthenticationException`
  public var name: String {
    id.split(separator: ".").last.map(String.init) ?? id
  }

  public var errorDescription: String? { message }
}

/// What answered is not a FOAM server.
public struct NotAFoamServer: Error { public init() {} }

/// Sends each message to a server over HTTP. foam3's TimeoutBox has no twin
/// here: URLSession has a timeout of its own.
public struct HTTPBox: Box {
  public let server: URL
  public var address: URL? { server }
  let http: URLSession

  public init(server: URL, http: URLSession = .shared) {
    self.server = server
    self.http = http
  }

  public func send(_ message: RPCMessage) async throws -> JSON {
    var request = URLRequest(
      url: server.appending(path: "service/\(message.service)")
    )
    request.httpMethod = "POST"
    request.setValue(
      "application/json; charset=utf-8",
      forHTTPHeaderField: "Content-Type"
    )
    request.httpBody = envelope(message).data
    let (data, _) = try await http.dataOrCancel(for: request)
    guard let reply = try? JSON(parsing: data)["message"], !reply.isNull else {
      throw NotAFoamServer()
    }
    if reply["class"] == "foam.box.RPCErrorMessage" {
      throw RemoteException(reply["data"])
    }
    return reply["data"]
  }

  private func envelope(_ message: RPCMessage) -> JSON {
    let call: JSON = [
      "class": "foam.box.RPCMessage", "name": .string(message.name),
      "args": .array([.null] + message.args)
    ]
    let sent = message.session.map { session -> JSON in
      [
        "class": "foam.box.SessionedMessage",
        "sessionId": .string(session.sessionId),
        "refreshSession": .bool(session.refreshSession), "message": call
      ]
    }
    return [
      "class": "foam.box.Envelope", "message": sent ?? call,
      "replyBox": ["class": "foam.box.HTTPReplyBox"]
    ]
  }
}

extension URLSession {
  /// `data(for:)`, where a cancelled call throws a `CancellationError`, as
  /// everywhere in Swift, and not a `URLError`.
  public func dataOrCancel(for request: URLRequest) async throws -> (
    Data, URLResponse
  ) {
    do { return try await data(for: request) } catch let error as URLError
      where error.code == .cancelled
    {
      throw CancellationError()
    }
  }
}

extension RemoteException {
  init(_ data: JSON) {
    let thrown = data["exception"]
    let message = [
      data["message"], thrown["message"], thrown["exceptionMessage"],
      thrown["title"]
    ].lazy.compactMap(String.init(json:)).first { !$0.isEmpty }
    self.init(
      id: String(json: data["id"]) ?? String(json: thrown["class"]) ?? "",
      message: message ?? ""
    )
  }
}

/// Sends a read once more when the connection was lost. A write is never sent
/// twice. foam3's RetryBox has the same name and does more: it repeats any
/// message, after any error, several times.
public struct RetryBox: Box {
  let delegate: any Box
  let pause: Duration
  public var userId: Int? { delegate.userId }
  public var address: URL? { delegate.address }

  public init(_ delegate: any Box, pause: Duration = .milliseconds(400)) {
    self.delegate = delegate
    self.pause = pause
  }

  public func send(_ message: RPCMessage) async throws -> JSON {
    do { return try await delegate.send(message) } catch let error as URLError
      where message.isRead && error.code == .networkConnectionLost
    {
      try await Task.sleep(for: pause)
      return try await delegate.send(message)
    }
  }
}

/// Puts the session on each message, and tells the app when the server no
/// longer knows it, so that it can ask the person to sign in again.
public struct SessionClientBox: Box {
  let delegate: any Box
  let session: SessionedMessage
  public let userId: Int?
  public var address: URL? { delegate.address }
  let onExpired: @Sendable () -> Void

  /// - userId: whose session it is, once they signed in.
  /// - refreshSessionTimer: true when a person is at work. Then the server's
  ///   clock for an unused session starts again with each message.
  public init(
    _ delegate: any Box,
    sessionId: String,
    userId: Int? = nil,
    refreshSessionTimer: Bool = true,
    onExpired: @escaping @Sendable () -> Void = {}
  ) {
    self.delegate = delegate
    session = SessionedMessage(
      sessionId: sessionId,
      refreshSession: refreshSessionTimer
    )
    self.userId = userId
    self.onExpired = onExpired
  }

  public func send(_ message: RPCMessage) async throws -> JSON {
    var message = message
    message.session = session
    do { return try await delegate.send(message) } catch let refusal
      as RemoteException
    {
      guard await isSignedOut(refusal) else { throw refusal }
      onExpired()
      throw RemoteException(
        id: "foam.core.auth.AuthenticationException",
        message: refusal.message
      )
    }
  }

  /// The server gives a session that it does not know to its anonymous user, as
  /// soon as an open service such as the menus is called with it. From then on
  /// the server answers "you may not" instead of "sign in". So after such a
  /// refusal the server is asked whose session it is.
  private func isSignedOut(_ refusal: RemoteException) async -> Bool {
    if refusal.name == "AuthenticationException" { return true }
    guard refusal.name == "AuthorizationException", let userId else {
      return false
    }
    var who = RPCMessage(
      service: "auth",
      name: "getCurrentSubject",
      args: [],
      isRead: true
    )
    who.session = session
    guard let subject = try? await delegate.send(who),
      let now = Int(json: subject["user"]["id"])
    else { return false }
    return now != userId
  }
}
