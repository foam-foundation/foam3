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

@Suite(.timeLimit(.minutes(1)))
struct WaitingChangeTests {
  private let farm = Farm()
  private var way: Way { farm.way }
  private var sam: Context { farm.sam }

  @Test func backToTheFirstValueAfterSamChangedItIsAnEdit() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.describe(barn: "north", "Closed")
    way.refuses("Not now.")
    await x.sendUnsent()
    #expect(try await x.waiting().first?.waitsFor == .REFUSAL)
    try await sam.rename(barn: "north", "Sam's")
    await x.refresh()
    #expect(try await x.barn("north")?.name == "Sam's", "Dana sees it")
    way.works()
    try await x.rename(barn: "north", "North")
    #expect(try await x.waiting().isEmpty)
    #expect(try await sam.barn("north")?.name == "North")
  }

  @Test func aValueThatDanaSawIsNoConflict() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.describe(barn: "north", "Closed")
    way.refuses("Not now.")
    await x.sendUnsent()
    try await sam.rename(barn: "north", "Sam's")
    await x.refresh()
    #expect(try await x.barn("north")?.name == "Sam's", "Dana sees it")
    way.works()
    try await x.rename(barn: "north", "Dana's")
    #expect(try await x.waiting().first?.waitsFor == nil)
  }

  @Test func anOldGateDoesNotGoBeforeItsNewBarn() async throws {
    let x = farm.phone()
    _ = try await (x.barnDAO.select(), x.gateDAO.select())
    way.breaks()
    let barn = try await x.barnDAO.put(Barn { $0.name = "East" })
    var gate = try #require(try await x.gateDAO.find("g1"))
    gate.barnId = barn.id
    try await x.gateDAO.put(gate)
    way.trouble { message in
      message.name == "put_" && message.args[0]["id"] == .string(barn.id)
        ? .error(RemoteException(id: "foam.X", message: "No.")) : nil
    }
    await x.sendUnsent()
    #expect(try await sam.barn(barn.id) == nil)
    #expect(try await sam.gateDAO.find("g1")?.barnId == "north")
  }

  @Test func aRowIsNotHeldByWhatItPointedAtBefore() async throws {
    let x = farm.phone()
    _ = try await x.gateDAO.select()
    way.breaks()
    var gate = try #require(try await x.gateDAO.find("g1"))
    let start = gate
    gate.name = "Back gate"
    try await x.gateDAO.put(gate, startedFrom: start)
    let change = try #require(try await x.waiting().first)
    let forwarder = try #require(x.sender?.forwarder("gateDAO"))
    #expect(forwarder.references(of: change).isEmpty)
    gate.barnId = "south"
    try await x.gateDAO.put(gate, startedFrom: start)
    let moved = try #require(try await x.waiting().first)
    #expect(forwarder.references(of: moved) == ["barnDAO/south"])
  }

  @Test func aGateOfADiscardedBarnAsksAPerson() async throws {
    let x = farm.phone()
    _ = try await (x.barnDAO.select(), x.gateDAO.select())
    way.breaks()
    let barn = try await x.barnDAO.put(Barn { $0.name = "East" })
    let gate = try await x.gateDAO.put(
      Gate { ($0.barnId, $0.name) = (barn.id, "East gate") }
    )
    try await #require(try await x.waiting().first).giveUp(x)
    way.works()
    await x.sendUnsent()
    #expect(try await sam.gateDAO.find(gate.id) == nil)
    let left = try #require(try await x.waiting().first)
    #expect(left.waitsFor == .DISCARDED_ROW)
    try await left.sendAgain(x)
    #expect(try await sam.gateDAO.find(gate.id) != nil, "Dana wants it so")
  }

  @Test func takeTheirsOfARefusalDoesNothing() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    way.refuses("No.")
    await x.sendUnsent()
    try await #require(try await x.waiting().first).takeTheirs(x)
    try await Task.sleep(for: .milliseconds(200))
    #expect(try await x.barn("north") != nil)
    #expect(try await x.waiting().count == 1)
  }

  @Test func aSaveThatAnotherRoundSentShowsTheRowOfTheServer()
    async throws
  {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.describe(barn: "north", "Closed")
    try await sam.rename(barn: "north", "Sam's")
    way.trouble("find_", .held)
    let round = Task { await x.sendUnsent() }
    #expect(try await until { way.calls("find_").count == 1 })
    var locked = try #require(try await x.barn("north"))
    let start = locked
    locked.description = "Locked"
    let save = Task { [locked] in
      try await x.barnDAO.put(locked, startedFrom: start)
    }
    #expect(
      try await until {
        try await x.waiting().first?.wanted["description"] == "Locked"
      }
    )
    way.go()
    _ = await round.value
    #expect(try await save.value.name == "Sam's", "what the form shows")
    try await Task.sleep(for: .milliseconds(200))
    #expect(try await x.waiting().isEmpty)
    #expect(try await sam.barn("north")?.description == "Locked")
    #expect(try await x.barn("north")?.name == "Sam's")
  }

  @Test func theWaitingTimeStartsAgainWhenThePersonIsBack() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    x.sender?.pause = .milliseconds(4)
    await x.sendUnsent()
    // after eight failures the next try is a second away
    #expect(try await until { way.calls("getCurrentSubject").count > 9 })
    await x.refresh()
    way.works()
    try await Task.sleep(for: .milliseconds(400))
    #expect(try await x.waiting().isEmpty)
  }

  @Test(arguments: [
    "java.lang.NullPointerException", "foam.dao.InternalException"
  ])
  func anErrorThatCanPassIsTriedAgain(id: String) async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    way.refuses("Oops.", id: id)
    await x.sendUnsent()
    #expect(try await x.waiting().map(\.waitsFor) == [.CONNECTION])
    for _ in 1...5 { await x.sendUnsent() }
    #expect(try await x.waiting().map(\.waitsFor) == [.REFUSAL])
  }

  /// The page must not say that the server never got it.
  @Test func aLostAnswerIsNotTheSameAsNoConnection() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    #expect(try await x.waiting().map(\.mayHaveArrived) == [false])
    way.trouble("put_", .lost)
    await x.sendUnsent()
    #expect(try await x.waiting().map(\.mayHaveArrived) == [true])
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

  /// The server said yes, and the phone could not write that down.
  @Test func aFullDiskAfterTheSaveIsNoRefusal() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    let folder = x.storage.unsentChanges(of: farm.owner).folder
    let file = folder.appending(path: "unsent")
    let permits = { @Sendable (isAllowed: Bool) in
      let files = FileManager.default
      try? files.setAttributes(
        [.posixPermissions: isAllowed ? 0o600 : 0o400],
        ofItemAtPath: file.path
      )
      try? files.setAttributes(
        [.posixPermissions: isAllowed ? 0o700 : 0o500],
        ofItemAtPath: folder.path
      )
    }
    way.onSave { row in
      permits(false)
      return row
    }
    try await x.rename(barn: "north", "Main")
    permits(true)
    #expect(try await sam.barn("north")?.name == "Main")
    #expect(try await x.waiting().map(\.waitsFor) == [.CONNECTION])
    await x.sendUnsent()
    #expect(try await x.waiting().isEmpty)
    #expect(way.calls("put_").count == 1, "it was sent once")
  }

  @Test func anEditDuringTheQuestionToTheServerIsRefusedAlone() async throws {
    let x = farm.phone()
    let north = try #require(try await x.barn("north"))
    way.trouble { message in
      if message.name == "find_" { return .held }
      return message.name == "put_" && message.args[0]["description"] == "Bad"
        ? .error(RemoteException(id: "foam.X", message: "No.")) : nil
    }
    var renamed = north, refused = north
    (renamed.name, refused.description) = ("Main", "Bad")
    let first = Task { [renamed] in try await x.barnDAO.put(renamed) }
    #expect(try await until { way.calls("find_").count == 1 })
    let second = Task { [refused] in try await x.barnDAO.put(refused) }
    #expect(
      try await until {
        try await x.waiting().first?.wanted["description"] == "Bad"
      }
    )
    way.go()
    #expect(try await first.value.name == "Main")
    await #expect(throws: RemoteException.self) { try await second.value }
    let there = try await sam.barn("north")
    #expect(there?.name == "Main" && there?.description != "Bad")
    #expect(try await x.waiting().isEmpty)
  }

  @Test func aSwitchThatGoesBackDuringASlowSaveIsSaved() async throws {
    for (cache, held) in [
      (true, "find_"), (true, "put_"), (false, "put_")
    ] {
      let farm = Farm(), x = farm.phone(cache: cache)
      var north = try #require(try await x.barn("north"))
      let isWaiting = { (name: String) in
        try await until {
          try await x.waiting().first?.wanted["name"] == .string(name)
        }
      }
      let calls = farm.way.calls(held).count
      farm.way.trouble(held, .held)
      north.name = "Main"
      let first = Task { [north] in try await x.barnDAO.put(north) }
      #expect(try await isWaiting("Main"))
      #expect(
        try await until { farm.way.calls(held).count > calls }
      )
      north.name = "North"
      let second = Task { [north] in try await x.barnDAO.put(north) }
      try await Task.sleep(for: .milliseconds(20))
      farm.way.go()
      _ = try await (first.value, second.value)
      await x.sendUnsent()
      #expect(
        try await farm.sam.barn("north")?.name == "North",
        "cache: \(cache), slow: \(held)"
      )
      #expect(
        try await x.barn("north")?.name == "North",
        "cache: \(cache), slow: \(held)"
      )
      #expect(try await x.waiting().isEmpty)
    }
  }

  // MARK: A row that stays in the hand

  @Test func aSwitchThatGoesThereAndBackIsSavedBothTimes() async throws {
    for isOffline in [false, true] {
      let farm = Farm(), x = farm.phone()
      var north = try #require(try await x.barn("north"))
      if isOffline { farm.way.breaks() }
      for name in ["Main", "North", "Main", "North", "Main"] {
        north.name = name
        try await x.barnDAO.put(north)
        #expect(try await x.barn("north")?.name == name)
      }
      farm.way.works()
      await x.sendUnsent()
      #expect(try await x.waiting().isEmpty)
      #expect(try await farm.sam.barn("north")?.name == "Main")
    }
  }

  @Test func theOldRowTakesAChangeBack() async throws {
    let x = farm.phone()
    let old = try #require(try await x.barn("north"))
    var new = old
    new.name = "Main"
    try await x.barnDAO.put(new)
    try await x.barnDAO.put(old)
    #expect(try await sam.barn("north")?.name == "North")
  }

  @Test func aRemovedRowCanBePutBack() async throws {
    for isOffline in [false, true] {
      let farm = Farm(), x = farm.phone()
      let north = try #require(try await x.barn("north"))
      try await x.barnDAO.remove(north)
      #expect(try await farm.sam.barn("north") == nil)
      if isOffline { farm.way.breaks() }
      try await x.barnDAO.put(north)
      #expect(try await x.barn("north")?.name == "North")
      farm.way.works()
      await x.sendUnsent()
      #expect(try await farm.sam.barn("north")?.name == "North")
      #expect(try await x.waiting().isEmpty)
    }
  }

  // MARK: Two edits of one row, one of them refused

  @Test func aRefusedEditDoesNotTakeAnEarlierOneAlong() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.trouble { call in
      guard call.name == "put_" else { return nil }
      if call.args[0]["id"] == "south" { return .held }
      return call.args[0]["description"] == "BAD"
        ? .error(RemoteException(id: "foam.X", message: "No.")) : nil
    }
    // both edits of the north barn wait for their turn, as one change
    let south = Task { try await x.rename(barn: "south", "East") }
    #expect(try await until { way.calls("put_").count == 1 })
    let good = Task { try await x.rename(barn: "north", "Main") }
    #expect(try await until { try await x.waiting().count == 2 })
    let bad = Task { try await x.describe(barn: "north", "BAD") }
    #expect(
      try await until {
        try await x.waiting().last?.wanted["description"] == "BAD"
      }
    )
    way.go()
    _ = try await south.value
    #expect(try await good.value.name == "Main")
    await #expect(throws: RemoteException.self) { try await bad.value }
    #expect(try await sam.barn("north")?.name == "Main")
    #expect(try await x.waiting().isEmpty)
    #expect(
      try await until {
        let shown = try await x.barn("north")
        return shown?.name == "Main" && shown?.description == ""
      }
    )
  }

  @Test func twoEditsOfARefusedChangeEndWithARefusal() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "South")
    way.refuses()
    await x.sendUnsent()
    let one = Task { try await x.rename(barn: "north", "East") }
    let two = Task { try await x.describe(barn: "north", "Red") }
    await #expect(throws: RemoteException.self) { try await one.value }
    await #expect(throws: RemoteException.self) { try await two.value }
    #expect(try await x.waiting().count == 1)
  }

  @Test func aRefusalDuringARefreshKeepsTheNewerRow() async throws {
    let refusal = RemoteException(id: "foam.X", message: "No.")
    for error in [refusal, URLError(.timedOut)] as [any Error] {
      let farm = Farm(), x = farm.phone()
      _ = try await x.barnDAO.select()
      try await farm.sam.rename(barn: "north", "Sam's")
      farm.way.trouble { call in
        call.name == "select_"
          ? .held : call.name == "put_" ? .error(error) : nil
      }
      let refresh = Task { await x.refresh() }
      #expect(try await until { farm.way.calls("select_").count == 2 })
      _ = try? await x.describe(barn: "north", "Red")
      farm.way.go()
      _ = await refresh.value
      #expect(try await x.barn("north")?.name == "Sam's")
      let isRefused = error is RemoteException
      #expect(
        try await x.barn("north")?.description == (isRefused ? "" : "Red")
      )
    }
  }

  // MARK: What an edit starts from

  @Test func aGateOfARemovedBarnAsksAPerson() async throws {
    let x = farm.phone()
    _ = try await (x.barnDAO.select(), x.gateDAO.select())
    way.breaks()
    let barn = try await x.barnDAO.put(Barn { $0.name = "East" })
    let gate = try await x.gateDAO.put(
      Gate { ($0.barnId, $0.name) = (barn.id, "East gate") }
    )
    try await x.barnDAO.remove(barn)
    way.works()
    await x.sendUnsent()
    #expect(try await sam.gateDAO.find(gate.id) == nil)
    #expect(try await x.waiting().map(\.waitsFor) == [.DISCARDED_ROW])
  }

  @Test func withoutACopyAPlainPutStartsFromTheRowOfTheServer() async throws {
    let x = farm.phone(cache: false)
    let saved = try await x.rename(barn: "north", "Main")
    #expect(saved.name == "Main")
    #expect(try await x.waiting().isEmpty)
    #expect(try await sam.barn("north")?.name == "Main")
  }

  @Test func aSecondRowThatADecoratorChangesIsNotANewOne() async throws {
    struct Closing: ProxyDAO {
      var delegate: any DAO<Barn>
      func put(_ barn: Barn) async throws -> Barn {
        var north = try await delegate.find("north")!
        north.description = ""
        try await delegate.put(north)
        return try await delegate.put(barn)
      }
    }
    try await sam.describe(barn: "north", "The only barn")
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    try await Closing(delegate: x.barnDAO).put(
      Barn { $0.name = "East" },
      startedFrom: nil
    )
    #expect(try await x.waiting().isEmpty)
    #expect(try await sam.barn("north")?.description == "")
    #expect(try await sam.barnDAO.count() == 3)
  }

  // MARK: Another server, another version

  @Test func aChangeOfOneServerIsNotSentToAnother() async throws {
    let folder = TemporaryFolder(), other = Farm()
    let phone = { (server: MemoryBox, address: String) in
      let way = Way(server, userId: 7, address: URL(string: address)!)
      let x = Context(
        box: RetryBox(way),
        models: Context.served,
        storage: folder.another
      ).with(EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: true, saf: true))
      x.sender?.pause = .seconds(1000)
      return (x, way)
    }
    let (a, wayToA) = phone(way.server, "https://a.example.com/")
    _ = try await a.barnDAO.select()
    wayToA.breaks()
    try await a.rename(barn: "north", "Main")

    let (b, wayToB) = phone(other.way.server, "https://b.example.com")
    wayToB.breaks()
    await #expect(throws: URLError.self) { try await b.barnDAO.select() }
    wayToB.works()
    #expect(try await b.waiting().isEmpty)
    await b.sendUnsent()
    #expect(try await other.sam.barn("north")?.name == "North")

    // the same server, whichever way its address is written
    let (again, _) = phone(way.server, "http://A.example.com")
    await again.sendUnsent()
    #expect(try await sam.barn("north")?.name == "Main")
  }

  @Test func aQuestionOfADAOThatIsGoneCanBeDiscarded() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Dana's")
    try await sam.rename(barn: "north", "Sam's")
    way.works()
    await x.sendUnsent()
    #expect(try await x.waiting().map(\.waitsFor) == [.CONFLICT])
    // the next version of the app has no `saf` for barns
    let next = Context(
      box: way,
      models: Context.served,
      storage: FileSystemStorage(folder: x.storage.folder)
    )
    await next.sendUnsent()
    let change = try #require(try await next.waiting().first)
    #expect(change.waitsFor == .ANOTHER_VERSION)
    try await change.giveUp(next)
    #expect(try await next.waiting().isEmpty)
  }
}
