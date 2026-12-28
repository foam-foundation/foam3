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

/// A phone with a web socket: it breaks with the connection.
private final class Socket: Box {
  let way: Way
  private let down = Mutex(false)
  init(_ way: Way) { self.way = way }
  var userId: Int? { way.userId }
  func breaks() async {
    down.withLock { $0 = true }
    way.breaks()
    await way.server.hangUp(URLError(.networkConnectionLost))
  }

  func works() {
    down.withLock { $0 = false }
    way.works()
  }

  func send(_ message: RPCMessage) async throws -> JSON {
    try await way.send(message)
  }

  func listen(to service: String) -> AsyncThrowingStream<DAOEvent, any Error> {
    if down.withLock({ $0 }) {
      return AsyncThrowingStream {
        $0.finish(throwing: URLError(.notConnectedToInternet))
      }
    }
    return way.server.listen(to: service)
  }
}

@Suite(.timeLimit(.minutes(1)))
struct SocketTests {
  private let farm = Farm()
  private var way: Way { farm.way }
  private var sam: Context { farm.sam }

  private func phone(_ box: any Box) -> Context {
    let x = Context(
      box: box,
      models: Context.served,
      storage: FileSystemStorage(
        folder: .temporaryDirectory.appending(path: UUID().uuidString)
          .appending(path: "foam")
      )
    ).with(EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: true, saf: true))
      .with(EasyDAO(of: Gate.self, daoKey: "gateDAO", cache: true, saf: true))
    x.sender?.pause = .seconds(1000)
    return x
  }

  @Test(arguments: [false, true])
  func aDiscardedChangeIsGoneFromTheList(hasSocket: Bool) async throws {
    let socket = Socket(way)
    let x = phone(hasSocket ? socket : way)
    _ = try await x.barnDAO.select()
    await socket.breaks()
    try await x.rename(barn: "north", "Main")
    try await #require(try await x.waiting().first).giveUp(x)
    #expect(try await x.waiting().isEmpty)
    try await Task.sleep(for: .milliseconds(300))
    #expect(try await x.barn("north")?.name == "North")
  }

  @Test func takeTheirsWithNoConnectionShowsTheirs() async throws {
    let socket = Socket(way), x = phone(socket)
    _ = try await x.barnDAO.select()
    await socket.breaks()
    try await x.rename(barn: "north", "Dana's")
    try await sam.rename(barn: "north", "Sam's")
    socket.works()
    await x.refresh()
    let change = try #require(try await x.waiting().first)
    #expect(change.waitsFor == .CONFLICT)
    await socket.breaks()
    try await change.takeTheirs(x)
    #expect(try await x.waiting().isEmpty)
    try await Task.sleep(for: .milliseconds(300))
    #expect(try await x.barn("north")?.name == "Sam's")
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
