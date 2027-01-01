/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import FarmModel
import Foundation
import Testing
@testable import Foam

/// The copies on the phone of a person who is signed in.
@Suite(.timeLimit(.minutes(1)))
struct PhoneCopyTests {
  private let farm = Farm()
  private var way: Way { farm.way }
  private var sam: Context { farm.sam }

  @Test func theCopiesOfAnotherPersonAreDeletedBeforeTheFirstRead()
    async throws
  {
    let dana = farm.phone()
    _ = try await dana.barnDAO.select()
    // the session ended by itself, so nobody cleared the storage
    let other = farm.phone(userId: 8)
    await #expect(throws: (any Error).self) { try await dana.barnDAO.select() }
    let cut = Way(MemoryBox(), userId: 8)
    cut.breaks()
    let y = Context(box: cut, models: Context.served, storage: other.storage)
      .with(EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: true))
    await #expect(throws: URLError.self) { try await y.barnDAO.select() }
  }

  @Test func aCopyOfOneServerIsNotShownForAnother() async throws {
    let folder = TemporaryFolder(), other = Farm()
    let phone = { (server: MemoryBox, address: String) in
      let way = Way(server, userId: 7, address: URL(string: address)!)
      let x = Context(
        box: RetryBox(way),
        models: Context.served,
        storage: folder.another
      ).with(EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: true))
      return (x, way)
    }
    let (a, _) = phone(way.server, "https://a.example.com/")
    _ = try await a.barnDAO.select()

    // the same server, whichever way its address is written
    let (again, wayToA) = phone(way.server, "http://A.example.com")
    wayToA.breaks()
    #expect(try await again.barnDAO.select().count == 2)

    let (b, wayToB) = phone(other.way.server, "https://b.example.com")
    wayToB.breaks()
    await #expect(throws: URLError.self) { try await b.barnDAO.select() }
  }

  /// A reading that began before Sam's change does not have it.
  @Test func aRefreshReadsWhatChangedBeforeIt() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    await x.refresh()
    // the rows of this reading are there, and it is not done yet
    way.trouble("getCurrentSubject", .held)
    let asked = way.calls("getCurrentSubject").count
    _ = try await x.barnDAO.select()
    #expect(
      try await until { way.calls("getCurrentSubject").count > asked }
    )
    try await sam.rename(barn: "north", "Sam's")
    let refresh = Task { await x.refresh() }
    try await Task.sleep(for: .milliseconds(50))
    way.go()
    _ = await refresh.value
    #expect(try await x.barn("north")?.name == "Sam's")
  }

  @Test func aPermissionIsKnownWithNoConnection() async throws {
    let x = farm.phone()
    #expect(try await x.check("barn.create"))
    way.breaks()
    #expect(try await farm.phone().check("barn.create"))
    await #expect(throws: URLError.self) {
      try await x.check("barn.remove.north")
    }
    // an app whose DAOs all need a connection asks each time
    let plain = Context(box: way, storage: x.storage)
    await #expect(throws: URLError.self) {
      try await plain.check("barn.create")
    }
  }
}
