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
  private let forgot = Mutex(false)
  init(_ way: Way) { self.way = way }
  var userId: Int? { 7 }
  func forgets() { forgot.withLock { $0 = true } }
  func send(_ message: RPCMessage) async throws -> JSON {
    guard forgot.withLock({ $0 }) else { return try await way.send(message) }
    switch message.name {
    case "getCurrentSubject": return ["user": ["id": 1]]
    // foam3's AuthorizationDAO leaves out what the user may not read
    case "select_":
      return ["class": "foam.dao.ArraySink", "array": []]
    case "find_": return .null
    default: return try await way.send(message)
    }
  }
}

@Suite(.timeLimit(.minutes(1)))
struct ForgottenSessionTests {
  private let farm = Farm()

  private func phone(_ box: any Box) -> Context {
    Context(
      box: box,
      models: Context.served,
      storage: FileSystemStorage(
        folder: .temporaryDirectory.appending(path: UUID().uuidString)
      )
    ).with(EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: true))
  }

  @Test func aForgottenSessionDoesNotEmptyTheCopy() async throws {
    let box = Forgetting(farm.way), x = phone(box)
    #expect(try await x.barnDAO.select().count == 2)
    box.forgets()
    await x.refresh()
    #expect(try await x.barnDAO.select().count == 2)
  }
}
