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

  func works() {
    breaks { _ in nil }
    failsAfterASave.withLock { $0 = false }
  }

  /// The server saves the row, and then a rule of the server fails.
  let failsAfterASave = Mutex(false)

  func listen(to service: String) -> AsyncThrowingStream<DAOEvent, any Error> {
    followed.withLock { $0.append(service) }
    return AsyncThrowingStream { $0.finish(throwing: ListenUnsupported()) }
  }

  func send(_ message: RPCMessage) async throws -> JSON {
    if let error = trouble.withLock({ $0 })(message) { throw error }
    if message.name == "getCurrentSubject" { return ["user": ["id": 7]] }
    let answer = try await server.send(message)
    if message.name == "put_", failsAfterASave.withLock({ $0 }) {
      throw RemoteException(id: "foam.X", message: "A rule failed.")
    }
    return answer
  }
}

/// Dana works on a phone. Sam works at a desk, with the server itself.
struct UnsentTests {
  private let way: Way
  private let x: Context
  private let sam: Context

  init() {
    let server = MemoryBox([
      "barnDAO": [("north", "North"), ("south", "South")].map { row in
        Barn { ($0.id, $0.name) = row }
      }, "gateDAO": [Gate](), "horseDAO": [Horse]()
    ])
    way = Way(server)
    sam = Context(box: server, models: Context.served)
    let folder = URL.temporaryDirectory.appending(path: UUID().uuidString)
    x = Context(
      box: way,
      models: Context.served,
      storage: FileSystemStorage(folder: folder.appending(path: "foam"))
    ).with(
      EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: true, saf: true)
    ).with(
      EasyDAO(of: Horse.self, daoKey: "horseDAO", cache: true, saf: true)
    )
    // a test says itself when the next try is
    x.sender?.pause = .seconds(1000)
  }

  private func barn(_ id: String = "north") async throws -> Barn {
    try #require(try await x.barnDAO.find(id))
  }

  private func record(_ id: String = "north") async throws -> Record<Barn> {
    Record(try await barn(id), in: "barnDAO", x: x, mode: .VIEW)
  }

  private func change(_ record: Record<Barn>, _ name: String) async -> Bool {
    record.edit()
    record.draft.name = name
    return await record.save()
  }

  private func samRenames(_ name: String) async throws {
    var barn = try #require(try await sam.barnDAO.find("north"))
    barn.name = name
    try await sam.barnDAO.put(barn)
  }

  private func samDescribes(_ text: String) async throws {
    var barn = try #require(try await sam.barnDAO.find("north"))
    barn.description = text
    try await sam.barnDAO.put(barn)
  }

  private func following() -> Unsent {
    let unsent = Unsent(x: x)
    unsent.follow(AsyncStream { _ in })
    return unsent
  }

  // MARK: The form

  @Test func aFormSavesWithNoConnection() async throws {
    let record = try await record()
    way.breaks()
    #expect(await change(record, "Main"))
    #expect(record.mode == .VIEW && record.data.name == "Main")
    #expect(try await barn().name == "Main")
    #expect(try await sam.barnDAO.find("north")?.name == "North")
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barnDAO.find("north")?.name == "Main")
  }

  @Test func aFormAsksAboutAValueThatThePhoneKnows() async throws {
    let record = try await record()
    record.edit()
    // Sam's value is in the copy before Dana saves
    try await samRenames("Sam's")
    await x.refresh()
    record.draft.name = "Dana's"
    #expect(await !record.save())
    #expect(record.refusal is ChangedByOther && record.draft.name == "Dana's")
    #expect(try await x.unsent.count() == 0)
    #expect(try await sam.barnDAO.find("north")?.name == "Sam's")
    #expect(await record.save(), "now Dana has seen it")
    #expect(try await sam.barnDAO.find("north")?.name == "Dana's")
  }

  @Test func aValueThatThePhoneDoesNotKnowIsAskedAboutLater() async throws {
    let record = try await record()
    way.breaks()
    try await samRenames("Sam's")
    #expect(await change(record, "Dana's"))
    way.works()
    await x.sendUnsent()
    let waiting = try await x.unsent.select()
    #expect(waiting.map(\.waitsFor) == [.CONFLICT])
    #expect(try await sam.barnDAO.find("north")?.name == "Sam's")
  }

  @Test func anotherFieldOfSomebodyElseStays() async throws {
    let record = try await record()
    record.edit()
    try await samDescribes("Red")
    await x.refresh()
    way.breaks()
    record.draft.name = "Main"
    #expect(await record.save())
    #expect(record.data.description == "Red")
    way.works()
    await x.sendUnsent()
    let row = try #require(try await sam.barnDAO.find("north"))
    #expect(row.name == "Main" && row.description == "Red")
  }

  /// The form has a row that is older than the copy, so a save of that one
  /// would undo what Sam wrote.
  @Test func withoutTheNewestRowNothingIsSaved() async throws {
    let record = try await record()
    record.edit()
    try await samDescribes("Red")
    await x.refresh()
    way.breaks { message in
      message.name == "select_" ? RemoteException(id: "foam.X", message: "No.")
        : nil
    }
    _ = await x.refresh()
    record.draft.name = "Main"
    #expect(await !record.save())
    #expect(record.draft.name == "Main")
    way.works()
    #expect(await record.save())
    let row = try #require(try await sam.barnDAO.find("north"))
    #expect(row.name == "Main" && row.description == "Red")
  }

  @Test func aFormDoesNotMakeARemovedRowAgain() async throws {
    let record = try await record()
    record.edit()
    try await sam.barnDAO.remove(record.data)
    await x.refresh()
    record.draft.name = "Main"
    #expect(await !record.save())
    #expect(record.refusal is RowIsGone)
    #expect(try await sam.barnDAO.find("north") == nil)
  }

  @Test func aNewRowWaitsAlsoBeforeTheFirstRead() async throws {
    way.breaks()
    let record = Record<Barn>(newIn: "barnDAO", x: x)
    record.draft.name = "West"
    #expect(await record.save())
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barnDAO.find(record.data.id)?.name == "West")
  }

  @Test func aNewRowIsMadeWithNoConnection() async throws {
    _ = try await barn()
    way.breaks()
    let record = Record<Barn>(newIn: "barnDAO", x: x)
    record.draft.name = "West"
    #expect(await record.save())
    #expect(!record.data.id.isEmpty && !record.mayBeSaved)
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barnDAO.find(record.data.id)?.name == "West")
  }

  @Test func aRefusedNewRowStaysInTheFormAndCanBeSavedAgain() async throws {
    way.breaks(RemoteException(id: "foam.X", message: "No."))
    let record = Record<Barn>(newIn: "barnDAO", x: x)
    record.draft.name = "West"
    #expect(await !record.save())
    #expect(record.mode == .CREATE && !record.mayBeSaved)
    #expect(try await x.unsent.count() == 0)
    way.breaks()
    #expect(await record.save())
    #expect(try await x.unsent.count() == 1)
  }

  @Test func aSecondSaveAfterAnErrorOfTheServerMakesNoSecondRow() async throws {
    _ = try await barn()
    let record = Record<Barn>(newIn: "barnDAO", x: x)
    record.draft.name = "West"
    way.failsAfterASave.withLock { $0 = true }
    #expect(await !record.save())
    way.works()
    #expect(await record.save())
    #expect(
      try await sam.barnDAO.where(EQ(Barn.NAME, "West")).count() == 1
    )
    #expect(try await x.unsent.count() == 0)
  }

  @Test func aNewRowWithANumberSaysThatItNeedsAConnection() async throws {
    way.breaks()
    let record = Record<Horse>(newIn: "horseDAO", x: x)
    record.draft.name = "Bo"
    #expect(await !record.save())
    #expect(record.refusal is NeedsConnection)
    #expect(record.draft.name == "Bo" && record.mode == .CREATE)
    #expect(try await x.unsent.count() == 0)
    way.works()
    #expect(await record.save())
    #expect(try await sam.horseDAO.select().map(\.name) == ["Bo"])
  }

  @Test func aRowIsDeletedWithNoConnection() async throws {
    let record = try await record()
    way.breaks()
    #expect(await record.remove())
    await record.readAgain()
    #expect(record.refusal == nil)
    #expect(try await x.barnDAO.find("north") == nil)
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barnDAO.find("north") == nil)
  }

  @Test func anActionRunsWithNoConnection() async throws {
    let record = try await record()
    way.breaks()
    #expect(
      await record.run(
        Action("close", label: "Close") { barn, _ in
          barn.description = "Closed"
        }
      )
    )
    #expect(record.data.description == "Closed")
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barnDAO.find("north")?.description == "Closed")
  }

  /// Sam saves while the action waits for a service.
  @Test func anActionKeepsWhatSomebodyElseChangedMeanwhile() async throws {
    let record = try await record()
    let rename = Action<Barn>("rename", label: "Rename") { [self] barn, x in
      try await samDescribes("Red")
      await x.refresh()
      barn.name = "Main"
    }
    #expect(await record.run(rename))
    let row = try #require(try await sam.barnDAO.find("north"))
    #expect(row.name == "Main" && row.description == "Red")
    #expect(record.data.description == "Red" && !record.isDirty)
  }

  @Test func anActionOnTheSameFieldSavesNothing() async throws {
    let record = try await record()
    let rename = Action<Barn>("rename", label: "Rename") { [self] barn, x in
      try await samRenames("Sam's")
      await x.refresh()
      barn.name = "Main"
    }
    #expect(await !record.run(rename))
    #expect(record.refusal is ChangedByOther)
    #expect(try await sam.barnDAO.find("north")?.name == "Sam's")
    #expect(record.draft.name == "Sam's" && !record.isDirty, "what is shown")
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

  @Test func anImportStopsAtTheFirstRowThatNeedsAConnection() async throws {
    let file = try #require(RowFile(Data("Name\nBo\nAda\n".utf8)))
    let rows = RowImport<Horse>(
      file,
      into: "horseDAO",
      allows: Set(Permission.allCases),
      names: ReferenceNames(x: x)
    )
    await rows.read()
    way.breaks()
    await rows.save()
    let refused = RowImport<Horse>.Outcome.refused(
      message(for: NeedsConnection())
    )
    #expect(rows.lines.map(\.outcome) == [refused, .new])
  }

  // MARK: What a person may do

  @Test func aRowThatWasNeverOpenedCanBeChangedWithNoConnection() async throws {
    let record = try await record()
    way.breaks()
    await record.readPermissions()
    #expect(record.canUpdate && record.canRemove)
    #expect(
      await x.canCreate(
        Barn.self,
        daoKey: "barnDAO",
        within: [.create]
      )
    )
    // these need a connection anyway
    #expect(
      await !x.canCreate(Gate.self, daoKey: "gateDAO", within: [.create])
    )
    way.breaks(
      RemoteException(
        id: "foam.core.auth.AuthenticationException",
        message: ""
      )
    )
    await record.readPermissions()
    #expect(record.canUpdate && record.canRemove)
    // the server is there, and says no
    way.breaks(RemoteException(id: "foam.X", message: "No."))
    await record.readPermissions()
    #expect(!record.canUpdate && !record.canRemove)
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

  // MARK: The screens follow the copy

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

  // MARK: What waits

  @Test func aRowWithAnUnsentChangeIsMarkedUntilItIsSent() async throws {
    let unsent = following(), record = try await record()
    way.breaks()
    #expect(await change(record, "Main"))
    #expect(
      try await until { unsent.change(of: "north", in: "barnDAO") != nil }
    )
    #expect(unsent.change(of: "south", in: "barnDAO") == nil)
    #expect(unsent.change(of: "north", in: "gateDAO") == nil)
    #expect(unsent.changes.count == 1 && unsent.questions == 0)
    way.works()
    await unsent.refresh()
    #expect(try await until { unsent.changes.isEmpty })
    #expect(unsent.change(of: "north", in: "barnDAO") == nil)
  }

  @Test func aQuestionComesBeforeWhatGoesOutByItself() async throws {
    let unsent = following(), south = try await record("south")
    let north = try await record()
    way.breaks()
    #expect(await change(south, "Low"))
    #expect(await change(north, "Dana's"))
    try await samRenames("Sam's")
    way.breaks { message in
      message.name == "put_"
        ? RemoteException(id: "java.lang.RuntimeException", message: "") : nil
    }
    await x.sendUnsent()
    #expect(try await until { unsent.questions == 1 })
    #expect(unsent.changes.map(\.objId) == ["north", "south"])
  }

  @Test func aPersonHearsThatTheyHaveToSignIn() async throws {
    let unsent = following(), record = try await record()
    way.breaks()
    #expect(await change(record, "Main"))
    await unsent.send()
    #expect(unsent.signedOut == nil)
    way.breaks(
      RemoteException(
        id: "foam.core.auth.AuthenticationException",
        message: ""
      )
    )
    await unsent.refresh()
    #expect(unsent.signedOut != nil)
    #expect(try await x.unsent.select().map(\.waitsFor) == [.CONNECTION])
    way.works()
    await unsent.refresh()
    #expect(unsent.signedOut == nil)
    #expect(try await sam.barnDAO.find("north")?.name == "Main")
  }

  @Test func whatWaitsGoesOutWhenTheConnectionIsBack() async throws {
    let unsent = Unsent(x: x), record = try await record()
    let (reaches, reach) = AsyncStream.makeStream(of: Bool.self)
    unsent.follow(reaches)
    way.breaks()
    #expect(await change(record, "Main"))
    reach.yield(false)
    way.works()
    reach.yield(true)
    #expect(
      try await until { try await sam.barnDAO.find("north")?.name == "Main" }
    )
  }

  // MARK: The page

  @Test func bothValuesOfAConflictAreShown() async throws {
    let record = try await record()
    way.breaks()
    record.edit()
    (record.draft.name, record.draft.description) = ("Dana's", "Red")
    #expect(await record.save())
    try await samRenames("Sam's")
    way.works()
    await x.sendUnsent()
    let change = try #require(try await x.unsent.select().first)
    let row = try #require(ChangedRow<Barn>(change))
    #expect(row.disputed.map(\.property.label) == ["Name"])
    #expect(row.mine?.name == "Dana's" && row.theirs?.name == "Sam's")
    #expect(row.name == "Dana's")
    #expect(row.whatChanged == "Barn, changed: Name and Description")
    #expect(change.decisions == [.keepMine, .takeTheirs])
    try await Decision.takeTheirs.run(on: change, x)
    let there = try #require(try await sam.barnDAO.find("north"))
    #expect(there.name == "Sam's" && there.description == "Red")
    #expect(try await x.unsent.count() == 0)
  }

  @Test func eachDecisionDoesWhatItsButtonSays() async throws {
    let record = try await record()
    way.breaks()
    #expect(await change(record, "Dana's"))
    try await samRenames("Sam's")
    way.works()
    await x.sendUnsent()
    let question = try #require(try await x.unsent.select().first)
    try await Decision.keepMine.run(on: question, x)
    #expect(try await sam.barnDAO.find("north")?.name == "Dana's")

    way.breaks()
    #expect(await change(record, "Wrong"))
    let waiting = try #require(try await x.unsent.select().first)
    #expect(waiting.decisions == [.giveUp])
    try await Decision.giveUp.run(on: waiting, x)
    #expect(try await until { try await barn().name == "Dana's" })
    #expect(try await x.unsent.count() == 0)
  }

  @Test func aRefusedChangeCanBeSentAgain() async throws {
    let record = try await record()
    way.breaks()
    #expect(await change(record, "Main"))
    way.breaks(RemoteException(id: "foam.X", message: "The name is taken."))
    await x.sendUnsent()
    let change = try #require(try await x.unsent.select().first)
    #expect(change.decisions == [.sendAgain, .giveUp])
    #expect(
      change.message == "The server did not accept this: The name is taken."
    )
    way.works()
    try await Decision.sendAgain.run(on: change, x)
    #expect(try await sam.barnDAO.find("north")?.name == "Main")
  }

  @Test func theReasonIsAWholeSentence() {
    for waitsFor in WaitsFor.allCases {
      let change = UnsentChange(json: [
        "class": "foam.dao.UnsentChange", "waitsFor": .int(waitsFor.rawValue)
      ])!
      #expect(change.waitsFor == waitsFor)
      #expect(change.message.hasSuffix(".") || change.message.hasSuffix("?"))
      #expect(!change.decisions.isEmpty)
      // only a choice between two rows has theirs
      #expect(
        change.decisions.contains(.takeTheirs)
          == [.CONFLICT, .REMOVED_ROW, .CHANGED_ROW].contains(waitsFor)
      )
    }
  }

  @Test func whatHappenedToTheRowIsSaid() async throws {
    _ = try await barn()
    way.breaks()
    try await x.barnDAO.put(Barn { ($0.id, $0.name) = ("", "West") })
    try await x.barnDAO.remove(try await barn())
    let rows = try await x.unsent.orderBy(UnsentChange.CREATED).select()
      .compactMap { ChangedRow<Barn>($0) }
    #expect(rows.map(\.name) == ["West", "North"])
    #expect(rows.map(\.whatChanged) == ["Barn, new", "Barn, deleted"])
  }

  @Test func whatARefusedChangeLosesIsNotInDoubt() async throws {
    _ = try await barn()
    way.breaks(RemoteException(id: "foam.X", message: "No."))
    await #expect(throws: RemoteException.self) {
      try await x.barnDAO.put(Barn { $0.name = "West" })
    }
    way.breaks()
    try await x.barnDAO.put(Barn { $0.name = "West" })
    way.breaks {
      $0.name == "put_" ? RemoteException(id: "foam.X", message: "No.") : nil
    }
    await x.sendUnsent()
    let change = try #require(try await x.unsent.select().first)
    #expect(change.waitsFor == .REFUSAL && change.mayHaveArrived)
    #expect(
      String(localized: change.whatIsLost)
        == "The server refused it, so it is lost."
    )
  }

  /// Otherwise the page says that somebody else deleted the row.
  @Test func thePageOfADiscardedNewRowCloses() async throws {
    _ = try await barn()
    way.breaks()
    try await x.barnDAO.put(Barn { $0.name = "West" })
    var edited = try await barn()
    edited.name = "Main"
    try await x.barnDAO.put(edited)
    let changes = try await x.unsent.orderBy(UnsentChange.CREATED).select()
    #expect(changes.map { $0.isWithoutRow(after: .giveUp) } == [true, false])
    #expect(changes.allSatisfy { !$0.isWithoutRow(after: .sendAgain) })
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
