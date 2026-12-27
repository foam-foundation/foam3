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

/// A server that forgets the session: from then on its anonymous user asks.
private final class Forgetting: Box {
  let way: Way
  /// The anonymous user may read these rows too.
  let isPublic: Bool
  private let forgot = Mutex(false)
  init(_ way: Way, isPublic: Bool = false) {
    (self.way, self.isPublic) = (way, isPublic)
  }
  var userId: Int? { 7 }
  func forgets() { forgot.withLock { $0 = true } }
  func send(_ message: RPCMessage) async throws -> JSON {
    guard forgot.withLock({ $0 }) else { return try await way.send(message) }
    switch message.name {
    case "getCurrentSubject": return ["user": ["id": 1]]
    // foam3's AuthorizationDAO leaves out what the user may not read
    case "select_" where !isPublic:
      return ["class": "foam.dao.ArraySink", "array": []]
    case "find_" where !isPublic: return .null
    default: return try await way.send(message)
    }
  }
}

@Suite(.timeLimit(.minutes(1)))
struct ForgottenSessionTests {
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

  @Test func aForgottenSessionDoesNotEmptyTheCopy() async throws {
    let box = Forgetting(way), x = phone(box)
    #expect(try await x.barnDAO.select().count == 2)
    box.forgets()
    await x.refresh()
    #expect(try await x.barnDAO.select().count == 2)
  }

  @Test func aForgottenSessionSendsNoNewRow() async throws {
    let box = Forgetting(way), x = phone(box)
    _ = try await x.barnDAO.select()
    try await x.rename(barn: "north", "Main")
    box.forgets()
    let new = try await x.barnDAO.put(Barn { $0.name = "East" })
    #expect(try await sam.barn(new.id) == nil)
    #expect(try await x.waiting().count == 1)
  }

  @Test func aRowThatOnlyAnotherUserCannotSeeIsNotGone() async throws {
    let box = Forgetting(way), x = phone(box)
    _ = try await x.barnDAO.select()
    try await x.rename(barn: "north", "Main")
    box.forgets()
    try await x.rename(barn: "north", "East")
    #expect(try await x.waiting().map(\.waitsFor) == [.CONNECTION])
  }

  /// The server can start again while the phone has no connection.
  @Test func afterABreakTheServerIsAskedAgainWhoseSessionItIs() async throws {
    let box = Forgetting(way, isPublic: true), x = phone(box)
    _ = try await x.barnDAO.select()
    try await x.rename(barn: "north", "Main")
    way.breaks()
    try await x.rename(barn: "north", "East")
    way.works()
    box.forgets()
    await x.sendUnsent()
    #expect(try await sam.barn("north")?.name == "Main")
    #expect(try await x.waiting().map(\.waitsFor) == [.CONNECTION])
  }

  @Test func nothingIsTriedAgainAfterTheSessionEnded() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    x.sender?.pause = .milliseconds(5)
    way.breaks(
      RemoteException(
        id: "foam.core.auth.AuthenticationException",
        message: ""
      )
    )
    try await x.rename(barn: "north", "Main")
    try await Task.sleep(for: .milliseconds(100))
    let calls = way.calls.count
    try await Task.sleep(for: .milliseconds(200))
    #expect(way.calls.count == calls)
  }
}
