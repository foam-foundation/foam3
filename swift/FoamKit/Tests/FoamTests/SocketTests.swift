/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import FarmModel
import Foundation
import Synchronization
import Testing
@testable import Foam

/// A phone with a web socket.
private final class Socket: Box {
  let way: Way
  init(_ way: Way) { self.way = way }
  var userId: Int? { way.userId }
  func send(_ message: RPCMessage) async throws -> JSON {
    try await way.send(message)
  }

  func listen(to service: String) -> AsyncThrowingStream<DAOEvent, any Error> {
    way.server.listen(to: service)
  }
}

@Suite(.timeLimit(.minutes(1)))
struct SocketTests {
  private let farm = Farm()
  private var way: Way { farm.way }
  private var sam: Context { farm.sam }

  private func phone(_ box: any Box) -> Context {
    Context(
      box: box,
      models: Context.served,
      storage: FileSystemStorage(
        folder: .temporaryDirectory.appending(path: UUID().uuidString)
      )
    ).with(EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: true))
  }

  @Test func anOpenListHearsAgainAfterTheSocketBroke() async throws {
    let socket = Socket(way), x = phone(socket)
    _ = try await x.barnDAO.select()
    let heard = Mutex(0)
    let follow = Task {
      for try await _ in x.barnDAO.listen() {
        heard.withLock { $0 += 1 }
        _ = try? await x.barnDAO.select()
      }
    }
    try await Task.sleep(for: .milliseconds(200))
    // only the socket: the server restarted, or the phone went to another net
    await way.server.hangUp(URLError(.networkConnectionLost))
    try await Task.sleep(for: .milliseconds(200))
    let before = heard.withLock { $0 }
    try await sam.rename(barn: "north", "Sam's")
    try await Task.sleep(for: .seconds(2))
    #expect(heard.withLock { $0 } > before)
    follow.cancel()
  }
}
