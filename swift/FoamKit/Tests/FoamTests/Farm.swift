/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import FarmModel
import Foundation
import Synchronization
@testable import Foam

/// The way from a phone to a server. It can break before a call, and it can be
/// slow.
final class Way: Box {
  enum Trouble {
    /// The call does not arrive.
    case error(any Error)
    /// The call waits until `go`.
    case held
  }

  private struct State {
    var trouble: @Sendable (RPCMessage) -> Trouble? = { _ in nil }
    var calls: [RPCMessage] = []
    var isHeld = true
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

  func go() { state.withLock { $0.isHeld = false } }

  func send(_ message: RPCMessage) async throws -> JSON {
    let trouble = state.withLock { state in
      state.calls.append(message)
      return state.trouble(message)
    }
    switch trouble {
    case .error(let error): throw error
    case .held:
      while state.withLock({ $0.isHeld }) {
        try await Task.sleep(for: .milliseconds(1))
      }
    case nil: break
    }
    if message.service == "auth", message.name == "getCurrentSubject" {
      return ["user": ["id": .int(userId ?? 1)]]
    }
    return try await server.send(message)
  }
}

/// A server with barns, and the phone of Dana, which has a copy of them. Sam
/// works at a desk, with the server itself.
final class Farm: Sendable {
  static let dana = 7
  let way: Way
  let sam: Context
  private let folder: URL

  init() {
    let server = MemoryBox([
      "barnDAO": [
        Barn { ($0.id, $0.name) = ("north", "North") },
        Barn { ($0.id, $0.name) = ("south", "South") }
      ]
    ])
    way = Way(server, userId: Self.dana)
    sam = Context(box: server, models: Context.served)
    folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
  }

  deinit { try? FileManager.default.removeItem(at: folder) }

  /// The app starts. It finds the files of the last time.
  func phone(userId: Int? = Farm.dana) -> Context {
    Context(
      box: userId == Self.dana ? way : Way(way.server, userId: userId),
      models: Context.served,
      storage: FileSystemStorage(folder: folder)
    ).with(EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: true))
  }
}

extension Context {
  @discardableResult
  func rename(barn id: String, _ name: String) async throws -> Barn {
    var barn = try await barnDAO.find(id)!
    barn.name = name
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
