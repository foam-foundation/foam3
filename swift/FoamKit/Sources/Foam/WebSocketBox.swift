/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// What a DAO reports to a listener.
public enum DAOEvent: Hashable, Sendable {
  /// From now on every change is reported. What was read before may be out of
  /// date.
  case reset
  case put(JSON)
  /// Only the id of the row, or the two ends of a junction.
  case remove(JSON)
}

/// The server closed the connection, or does not answer any more.
struct ConnectionLost: Error {}

/// Adds listening to a box, over foam3's web socket. Each DAO that is listened
/// to has a socket of its own, as in foam3's JS client.
public struct WebSocketBox: Box {
  let delegate: any Box
  let server: URL
  let sessionId: String
  let http: URLSession
  public var userId: Int? { delegate.userId }
  public var address: URL? { delegate.address ?? server }
  /// The server closes a connection that is quiet for 30 seconds.
  let pause: Duration = .seconds(10), patience: Duration = .seconds(5)

  public init(
    _ delegate: any Box,
    server: URL,
    sessionId: String,
    http: URLSession = .shared
  ) {
    self.delegate = delegate
    self.server = server
    self.sessionId = sessionId
    self.http = http
  }

  public func send(_ message: RPCMessage) async throws -> JSON {
    try await delegate.send(message)
  }

  /// Ends with an error when the connection breaks or the server refuses. The
  /// listener decides whether to try again.
  public func listen(
    to service: String
  ) -> AsyncThrowingStream<DAOEvent, any Error> {
    AsyncThrowingStream { events in
      let socket = http.webSocketTask(with: address(of: service)),
        heard = Heard()
      let work = Task {
        // receive() does not end when its task is cancelled, only when its
        // socket is closed
        defer { socket.cancel(with: .goingAway, reason: nil) }
        do {
          socket.resume()
          try await socket.send(.string(Self.text(listenCall)))
          async let alive: Void = keepAlive(socket, heard)
          while true {
            guard case .string(let text) = try await socket.receive() else {
              continue
            }
            await heard.now()
            if let event = try Self.event(in: JSON(parsing: Data(text.utf8))) {
              events.yield(event)
            }
          }
          try await alive
        } catch {
          events.finish(throwing: error)
        }
      }
      events.onTermination = { _ in
        work.cancel()
        socket.cancel(with: .goingAway, reason: nil)
      }
    }
  }

  /// Asks for a sign of life, and closes the socket when none comes, which ends
  /// `receive`.
  private func keepAlive(_ socket: URLSessionWebSocketTask, _ heard: Heard)
    async throws
  {
    while true {
      try await Task.sleep(for: pause)
      let asked = ContinuousClock.now
      try await socket.send(.string(Self.text(Self.ping)))
      try await Task.sleep(for: patience)
      if await heard.last < asked {
        socket.cancel(with: .goingAway, reason: nil)
        throw ConnectionLost()
      }
    }
  }

  private actor Heard {
    private(set) var last = ContinuousClock.now
    func now() { last = .now }
  }

  private func address(of service: String) -> URL {
    var parts = URLComponents(
      url: server.appending(path: "service/\(service)"),
      resolvingAgainstBaseURL: false
    )
    parts?.scheme = server.scheme == "https" ? "wss" : "ws"
    return parts?.url ?? server
  }

  private static func reply(to name: String) -> JSON {
    [
      "class": "foam.box.SubBox", "name": .string(name),
      "delegate": ["class": "foam.box.ReturnBox"]
    ]
  }

  private static func envelope(_ message: JSON, replyTo name: String) -> JSON {
    [
      "class": "foam.box.Envelope", "message": message,
      "replyBox": reply(to: name)
    ]
  }

  private static func text(_ json: JSON) -> String {
    String(decoding: json.data, as: UTF8.self)
  }

  var listenCall: JSON {
    let call: JSON = [
      "class": "foam.box.RPCMessage", "name": "listen_",
      "args": [
        .null,
        ["class": "foam.dao.ClientSink", "delegate": Self.reply(to: "events")],
        .null
      ]
    ]
    return Self.envelope(
      [
        "class": "foam.box.SessionedMessage", "sessionId": .string(sessionId),
        "message": call
      ],
      replyTo: "listening"
    )
  }

  static var ping: JSON {
    envelope(["class": "foam.box.KeepAlivePing"], replyTo: "pong")
  }

  /// A message from the server as an event; nil when it is only a sign of life.
  static func event(in envelope: JSON) throws -> DAOEvent? {
    let name = envelope["message"]["name"],
      message = envelope["message"]["message"],
      args = [JSON](json: message["args"]) ?? []
    if message["class"] == "foam.box.RPCErrorMessage" {
      throw RemoteException(message["data"])
    }
    if name == "listening" { return .reset }
    guard name == "events", let row = args.first else { return nil }
    switch message["name"] {
    case "put": return .put(row)
    case "remove": return .remove(row)
    case "reset": return .reset
    default: return nil
    }
  }
}
