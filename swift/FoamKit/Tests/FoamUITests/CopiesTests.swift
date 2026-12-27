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
@testable import FoamUI

/// The way from the phone of Dana to the server. A test breaks it.
private nonisolated final class Way: Box {
  let server: MemoryBox
  let userId: Int? = 7
  private let trouble = Mutex<@Sendable (RPCMessage) -> (any Error)?>({ _ in
    nil
  })
  /// The DAOs for which a connection was left open.
  let followed = Mutex<[String]>([])

  init(_ server: MemoryBox) { self.server = server }

  func breaks(_ error: any Error = URLError(.notConnectedToInternet)) {
    breaks { _ in error }
  }

  func breaks(_ trouble: @escaping @Sendable (RPCMessage) -> (any Error)?) {
    self.trouble.withLock { $0 = trouble }
  }

  func works() { breaks { _ in nil } }

  func listen(to service: String) -> AsyncThrowingStream<DAOEvent, any Error> {
    followed.withLock { $0.append(service) }
    return AsyncThrowingStream { $0.finish(throwing: ListenUnsupported()) }
  }

  func send(_ message: RPCMessage) async throws -> JSON {
    if let error = trouble.withLock({ $0 })(message) { throw error }
    if message.name == "getCurrentSubject" { return ["user": ["id": 7]] }
    return try await server.send(message)
  }
}

/// Dana works on a phone. Sam works at a desk, with the server itself.
struct CopiesTests {
  private let way: Way
  private let x: Context
  private let sam: Context

  init() {
    let server = MemoryBox([
      "barnDAO": [("north", "North"), ("south", "South")].map { row in
        Barn { ($0.id, $0.name) = row }
      }, "gateDAO": [Gate]()
    ])
    way = Way(server)
    sam = Context(box: server, models: Context.served)
    let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
    x = Context(
      box: way,
      models: Context.served,
      storage: FileSystemStorage(folder: folder.appending(path: "foam"))
    ).with(EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: true))
  }

  private func barn(_ id: String = "north") async throws -> Barn {
    try #require(try await x.barnDAO.find(id))
  }

  private func record(_ id: String = "north") async throws -> Record<Barn> {
    Record(try await barn(id), in: "barnDAO", x: x, mode: .VIEW)
  }

  private func samRenames(_ name: String) async throws {
    var barn = try #require(try await sam.barnDAO.find("north"))
    barn.name = name
    try await sam.barnDAO.put(barn)
  }

  @Test func aReadOnlyDAOOffersNoChange() async throws {
    let readOnly = x.with(
      EasyDAO(of: Barn.self, daoKey: "barnDAO", readOnly: true)
    )
    let record = Record(
      try await barn(),
      in: "barnDAO",
      x: readOnly,
      mode: .VIEW
    )
    await record.readPermissions()
    #expect(!record.canUpdate && !record.canRemove)
    #expect(
      await !readOnly.canCreate(
        Barn.self,
        daoKey: "barnDAO",
        within: [.create]
      )
    )
    #expect(
      Set(Permission.allCases).possible(in: readOnly.barnDAO) == [.export]
    )
  }

  @Test func aListFollowsTheCopy() async throws {
    let list = DAOList<Barn>(x.barnDAO)
    await list.load()
    let following = Task { await list.follow() }
    defer { following.cancel() }
    try await x.barnDAO.put(Barn { ($0.id, $0.name) = ("east", "East") })
    #expect(
      try await until {
        list.rows.map(\.object.name) == ["East", "North", "South"]
      }
    )
  }

  @Test func aListWithNoCopyOpensNoConnection() async throws {
    let list = DAOList<Gate>(x.gateDAO)
    // it ends at once
    await list.follow()
    #expect(!list.isLoaded && way.followed.withLock { $0 }.isEmpty)
  }

  @Test func aPageThatComesLateGoesUnderTheRowsOfThatMoment() async throws {
    let gate = Gateway()
    let pages = LatePages(delegate: x.barnDAO, gate: gate)
    let list = DAOList<Barn>(pages, pageSize: 1)
    await list.load()
    #expect(list.rows.map(\.object.name) == ["North"])
    async let more: Void = list.loadMore()
    #expect(try await until { list.isReadingMore })
    var north = try await barn()
    north.name = "Main"
    try await x.barnDAO.put(north)
    await list.load()
    gate.isOpen.withLock { $0 = true }
    await more
    #expect(list.rows.map(\.object.name) == ["Main", "South"])
  }

  @Test func aRecordFollowsTheCopyAndAFormDoesNot() async throws {
    let record = try await record()
    let following = Task { await record.follow() }
    defer { following.cancel() }
    try await samRenames("Main")
    await x.refresh()
    #expect(try await until { record.data.name == "Main" })
    record.edit()
    record.draft.description = "Red"
    try await samRenames("Old")
    await x.refresh()
    await record.readAgain()
    #expect(record.data.name == "Main" && record.draft.description == "Red")
    record.cancel()
    await record.readAgain()
    #expect(record.data.name == "Old")
  }

  @Test func aRecordSaysThatItsRowIsGone() async throws {
    let record = try await record()
    try await sam.barnDAO.remove(record.data)
    await x.refresh()
    await record.readAgain()
    #expect(record.refusal is RowIsGone && record.data.name == "North")
  }

  @Test func anActionThatCallsAServiceShowsWhatItDid() async throws {
    let record = try await record()
    let close = Action<Barn>("close", label: "Close") { [sam] _, _ in
      try await sam.barnDAO.put(
        Barn { ($0.id, $0.name) = ("north", "Closed") }
      )
    }
    #expect(await record.run(close))
    #expect(record.data.name == "Closed")
    #expect(try await barn().name == "Closed")
  }

  @Test func aCopyHasItsAmountsWhenTheAppStartsWithNoConnection() async throws {
    let way = Way(
      MemoryBox([
        "billDAO": [Bill { ($0.id, $0.price, $0.currency) = ("a", 5, "JPY") }],
        "currencyDAO": [
          FarmModel.Currency { ($0.id, $0.precision) = ("JPY", 0) }
        ]
      ])
    )
    let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let start = {
      ReferenceNames(
        x: Context(
          box: way,
          models: ["billDAO": Bill.self],
          storage: FileSystemStorage(folder: folder)
        ).with(EasyDAO(of: Bill.self, daoKey: "billDAO", cache: true))
      )
    }
    // nobody opened the list of bills yet
    await start().open()
    way.breaks()
    let names = start()
    let bills: any DAO<Bill> = names.x.dao("billDAO")
    #expect(try await bills.count() == 1)
    #expect(try await names.currencies.find("JPY")?.precision == 0)
  }

  /// The copy is for reading.
  @Test func aFormWithNoConnectionSaysSoAndKeepsWhatWasTyped() async throws {
    let record = try await record()
    way.breaks()
    record.edit()
    record.draft.name = "Main"
    #expect(await !record.save())
    #expect(record.refusal is URLError && record.draft.name == "Main")
    #expect(try await barn().name == "North")
    way.works()
    #expect(await record.save())
    #expect(try await sam.barnDAO.find("north")?.name == "Main")
    #expect(try await barn().name == "Main")
  }

  @Test func theCopiesAreReadAgainWhenTheConnectionIsBack() async throws {
    let copies = Copies(x: x)
    let (reaches, reach) = AsyncStream.makeStream(of: Bool.self)
    copies.follow(reaches)
    #expect(try await barn().name == "North")
    reach.yield(false)
    try await samRenames("Main")
    #expect(try await barn().name == "North")
    reach.yield(true)
    #expect(try await until { try await barn().name == "Main" })
  }
}

private nonisolated final class Gateway: Sendable {
  let isOpen = Mutex(false)
}

/// The pages after the first one come when the test says so.
private nonisolated struct LatePages: ProxyDAO {
  var delegate: any DAO<Barn>
  let gate: Gateway

  func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Foam.Predicate?
  ) async throws -> S where S.Of == Barn {
    while skip > 0, !gate.isOpen.withLock({ $0 }) {
      try await Task.sleep(for: .milliseconds(1))
    }
    return try await delegate.select_(
      sink,
      skip: skip,
      limit: limit,
      order: order,
      predicate: predicate
    )
  }
}

/// Waits until something is true, and gives up after five seconds.
private func until(_ isTrue: () async throws -> Bool) async throws -> Bool {
  for _ in 0..<1000 {
    if try await isTrue() { return true }
    try await Task.sleep(for: .milliseconds(5))
  }
  return false
}
