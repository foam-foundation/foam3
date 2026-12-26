/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import FarmModel
import Foundation
import Synchronization
@testable import Foam

/// The way from a phone to a server. It can break before a call, after the
/// server did its work, or in the middle, and it can refuse.
final class Way: Box {
  enum Trouble {
    /// The call does not arrive.
    case error(any Error)
    /// The server does its work, and the answer gets lost.
    case lost
    /// The call waits until `go`.
    case held
  }

  private struct State {
    var trouble: @Sendable (RPCMessage) -> Trouble? = { _ in nil }
    var calls: [RPCMessage] = []
    var isHeld = true
    /// What the server sets itself in a row that is saved.
    var onSave: @Sendable (JSON) -> JSON = { $0 }
  }

  let server: MemoryBox
  let userId: Int?
  let address: URL?
  private let state = Mutex(State())

  init(_ server: MemoryBox, userId: Int?, address: URL? = nil) {
    (self.server, self.userId, self.address) = (server, userId, address)
  }

  /// The calls that the phone made, also those that did not arrive.
  var calls: [RPCMessage] { state.withLock { $0.calls } }
  func calls(_ name: String) -> [RPCMessage] {
    calls.filter { $0.name == name }
  }

  func onSave(_ change: @escaping @Sendable (JSON) -> JSON) {
    state.withLock { $0.onSave = change }
  }

  func breaks(_ error: any Error = URLError(.notConnectedToInternet)) {
    trouble { _ in .error(error) }
  }

  func works() { trouble { _ in nil } }
  func trouble(_ trouble: @escaping @Sendable (RPCMessage) -> Trouble?) {
    state.withLock { ($0.trouble, $0.isHeld) = (trouble, true) }
  }

  /// The trouble is only with calls of this name.
  func trouble(_ name: String, _ trouble: Trouble) {
    self.trouble { $0.name == name ? trouble : nil }
  }

  /// The server refuses to save.
  func refuses(_ message: String = "No.", id: String = "foam.X") {
    trouble("put_", .error(RemoteException(id: id, message: message)))
  }

  func go() { state.withLock { $0.isHeld = false } }

  func send(_ message: RPCMessage) async throws -> JSON {
    let (trouble, onSave) = state.withLock { state in
      state.calls.append(message)
      return (state.trouble(message), state.onSave)
    }
    switch trouble {
    case .error(let error): throw error
    case .held:
      while state.withLock({ $0.isHeld }) {
        try await Task.sleep(for: .milliseconds(1))
      }
    case .lost, nil: break
    }
    if message.service == "auth", message.name == "getCurrentSubject" {
      return ["user": ["id": .int(userId ?? 1)]]
    }
    var arrived = message
    if message.name == "put_" {
      arrived = RPCMessage(
        service: message.service,
        name: message.name,
        args: message.args.map(onSave),
        isRead: false
      )
    }
    let answer = try await server.send(arrived)
    if case .lost = trouble { throw URLError(.networkConnectionLost) }
    return answer
  }
}

/// A server with barns, gates and horses, and the phone of Dana. Sam works at a
/// desk, with the server itself.
final class Farm: Sendable {
  static let dana = 7
  var owner: FileSystemStorage.Owner { .init(userId: Self.dana, address: nil) }
  let way: Way
  let sam: Context
  private let folder: URL
  private let isOwner: Bool

  init() {
    let server = MemoryBox([
      "barnDAO": [
        Barn { ($0.id, $0.name) = ("north", "North") },
        Barn { ($0.id, $0.name) = ("south", "South") }
      ],
      "gateDAO": [
        Gate {
          ($0.id, $0.barnId, $0.name) = ("g1", "north", "North gate")
        }
      ], "horseDAO": [Horse { ($0.id, $0.name) = (1, "Bo") }]
    ])
    way = Way(server, userId: Self.dana)
    sam = Context(box: server, models: Context.served)
    folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
    isOwner = true
  }

  deinit { try? FileManager.default.removeItem(at: folder) }

  /// The app starts. It finds the files of the last time.
  func phone(
    cache: Bool = true,
    userId: Int? = Farm.dana,
    storage: FileSystemStorage? = nil
  ) -> Context {
    let x = Context(
      box: userId == Self.dana ? way : Way(way.server, userId: userId),
      models: Context.served,
      storage: storage ?? FileSystemStorage(folder: files)
    ).with(EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: cache, saf: true))
      .with(EasyDAO(of: Gate.self, daoKey: "gateDAO", cache: cache, saf: true))
      .with(
        EasyDAO(of: Horse.self, daoKey: "horseDAO", cache: cache, saf: true)
      )
    // a test says itself when the next try is
    x.sender?.pause = .seconds(1000)
    return x
  }

  private var files: URL { folder.appending(path: "foam") }

  /// The app ends in this moment and starts again. What it still did in memory
  /// is lost, and the files are as they are now.
  func restarted(cache: Bool = true) throws -> Context {
    let now = folder.appending(path: UUID().uuidString)
    try FileManager.default.createDirectory(
      at: now,
      withIntermediateDirectories: true
    )
    for name in ["foam", "foam-unsent"] {
      let from = folder.appending(path: name)
      if FileManager.default.fileExists(atPath: from.path) {
        try FileManager.default.copyItem(
          at: from,
          to: now.appending(path: name)
        )
      }
    }
    return phone(
      cache: cache,
      storage: FileSystemStorage(folder: now.appending(path: "foam"))
    )
  }

  /// The file with the unsent changes.
  var unsentFile: URL {
    folder.appending(path: "foam-unsent/\(Self.dana)/unsent")
  }
}

extension Context {
  /// The changes that wait, the oldest first.
  func waiting() async throws -> [UnsentChange] {
    try await unsent.orderBy(UnsentChange.CREATED).select()
  }

  @discardableResult
  func rename(barn id: String, _ name: String) async throws -> Barn {
    var barn = try await barnDAO.find(id)!
    barn.name = name
    return try await barnDAO.put(barn)
  }

  @discardableResult
  func describe(barn id: String, _ text: String) async throws -> Barn {
    var barn = try await barnDAO.find(id)!
    barn.description = text
    return try await barnDAO.put(barn)
  }

  func barn(_ id: String) async throws -> Barn? { try await barnDAO.find(id) }
}

/// Waits until something is true, and gives up after five seconds.
func until(_ isTrue: () async throws -> Bool) async throws -> Bool {
  for _ in 0..<1000 {
    if try await isTrue() { return true }
    try await Task.sleep(for: .milliseconds(5))
  }
  return false
}
