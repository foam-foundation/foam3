/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import FarmModel
import Foundation
import Testing
@testable import Foam

private let noConnection = URLError(.notConnectedToInternet)

/// The rules of a change that a person makes, each with a connection that
/// breaks before, during or after a call.
@Suite(.timeLimit(.minutes(1)))
struct StoreAndForwardDAOTests {
  private let farm = Farm()
  private var way: Way { farm.way }
  private var sam: Context { farm.sam }

  // MARK: A person saves

  @Test func aChangeIsOnThePhoneBeforeItIsSent() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.trouble("put_", .held)
    let save = Task { try await x.rename(barn: "north", "Main") }
    #expect(try await until { way.calls("put_").count == 1 })
    let file = try String(contentsOf: farm.unsentFile, encoding: .utf8)
    #expect(file.contains("Main"))
    way.go()
    _ = try await save.value
    #expect(try await sam.barn("north")?.name == "Main")
  }

  @Test func afterAYesNothingWaitsAndTheRowOfTheServerIsShown() async throws {
    let x = farm.phone()
    way.onSave { row in
      var row = Barn(json: row)!
      row.created = Date(timeIntervalSince1970: 5)
      return row.json
    }
    let saved = try await x.rename(barn: "north", "Main")
    #expect(saved.created == Date(timeIntervalSince1970: 5))
    #expect(try await x.barn("north") == saved)
    #expect(try await x.waiting().isEmpty)
  }

  @Test func aRefusalReachesThePersonWhoWaitsAndLeavesNothing() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.refuses("There is a barn with this name.")
    await #expect(
      throws: RemoteException(
        id: "foam.X",
        message: "There is a barn with this name."
      )
    ) { try await x.rename(barn: "north", "South") }
    #expect(try await x.waiting().isEmpty)
    #expect(try await x.barn("north")?.name == "North")
    let north = try #require(try await x.barn("north"))
    way.trouble("remove_", .error(RemoteException(id: "foam.X", message: "")))
    await #expect(throws: RemoteException.self) {
      try await x.barnDAO.remove(north)
    }
    #expect(try await x.waiting().isEmpty)
    #expect(try await x.barn("north") != nil)
  }

  @Test(
    arguments: [
      noConnection, URLError(.timedOut), NotAFoamServer(),
      RemoteException(id: "foam.core.auth.AuthenticationException", message: "")
    ] as [any Error]
  )
  func withNoAnswerTheChangeWaitsAndGoesOutLater(_ error: any Error)
    async throws
  {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks(error)
    #expect(try await x.rename(barn: "north", "Main").name == "Main")
    #expect(try await x.barn("north")?.name == "Main", "the copy stays")
    let change = try #require(try await x.waiting().first)
    #expect(change.waitsFor == .CONNECTION && change.objId == "north")
    #expect(try await sam.barn("north")?.name == "North")
    way.works()
    await x.refresh()
    #expect(try await sam.barn("north")?.name == "Main")
    #expect(try await x.waiting().isEmpty)
  }

  @Test func aLaterRefusalWaitsWithItsReasonForAPerson() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "South")
    way.refuses("There is a barn with this name.")
    await x.sendUnsent()
    var change = try #require(try await x.waiting().first)
    #expect(change.waitsFor == .REFUSAL)
    #expect(change.reason == "There is a barn with this name.")
    #expect(try await x.barn("north")?.name == "South")
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barn("north")?.name == "North", "nobody decided")
    try await change.sendAgain(x)
    #expect(try await sam.barn("north")?.name == "South")
    #expect(try await x.waiting().isEmpty)

    way.breaks()
    try await x.rename(barn: "north", "East")
    change = try #require(try await x.waiting().first)
    try await change.giveUp(x)
    #expect(try await x.waiting().isEmpty)
    #expect(try await until { try await x.barn("north")?.name == "South" })
  }

  @Test func aNewEditOfARefusedChangeIsSentAtOnce() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "South")
    way.refuses("One.")
    await x.sendUnsent()
    way.refuses("Two.")
    await #expect(throws: RemoteException.self) {
      try await x.rename(barn: "north", "East")
    }
    let change = try #require(try await x.waiting().first)
    #expect(change.reason == "Two." && change.waitsFor == .REFUSAL)
    #expect(change.wanted["name"] == "East")
    way.works()
    try await x.rename(barn: "north", "West")
    #expect(try await x.waiting().isEmpty)
    #expect(try await sam.barn("north")?.name == "West")
  }

  @Test func aRefusalLeavesAnOlderChangeAsItWas() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    let older = try await x.waiting()
    way.refuses()
    await #expect(throws: RemoteException.self) {
      try await x.describe(barn: "north", "Old")
    }
    #expect(try await x.waiting() == older)
    #expect(try await x.barn("north")?.name == "Main")
    #expect(try await x.barn("north")?.description == "")
  }

  // MARK: One list

  @Test func allDAOsShareOneListAndEachRowHasOneChange() async throws {
    let x = farm.phone()
    _ = try await (x.barnDAO.select(), x.gateDAO.select())
    way.breaks()
    try await x.rename(barn: "north", "Main")
    var gate = try #require(try await x.gateDAO.find("g1"))
    gate.name = "Main gate"
    try await x.gateDAO.put(gate)
    try await x.rename(barn: "north", "East")
    try await x.describe(barn: "north", "Old")
    let waiting = try await x.waiting()
    #expect(waiting.map(\.objId) == ["north", "g1"])
    #expect(waiting[0].before["name"] == "North", "before the first edit")
    #expect(waiting[0].wanted["name"] == "East")
    #expect(waiting[0].wanted["description"] == "Old")
    #expect(
      try await x.unsent.where(EQ(UnsentChange.DAO_KEY, "gateDAO")).count() == 1
    )
    await #expect(throws: CannotChange.self) {
      try await x.unsent.remove(waiting[0])
    }
  }

  @Test func backToTheOldValueLeavesNothingToSend() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    try await x.rename(barn: "north", "North")
    #expect(try await x.waiting().isEmpty)
  }

  @Test func onlyWhatThePersonChangedGoesOut() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    try await sam.describe(barn: "north", "Red")
    way.works()
    await x.refresh()
    let row = try #require(try await sam.barn("north"))
    #expect(row.name == "Main" && row.description == "Red")
    #expect(way.calls("put_").last?.args[0]["description"] == "Red")
    #expect(try await until { try await x.barn("north") == row })
  }

  // MARK: Answers that get lost

  @Test func aChangeThatArrivedIsNotSentTwice() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.trouble("put_", .lost)
    try await x.rename(barn: "north", "Main")
    var new = Barn { $0.name = "East" }
    new = try await x.barnDAO.put(new)
    #expect(!new.id.isEmpty, "the phone made the id")
    #expect(try await x.waiting().count == 2)
    way.works()
    await x.sendUnsent()
    #expect(try await x.waiting().isEmpty)
    #expect(way.calls("put_").count == 2)
    #expect(try await sam.barnDAO.count() == 3)
  }

  @Test func nobodyChoosesBetweenTwoValuesOfTheirOwn() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.trouble("put_", .lost)
    try await x.rename(barn: "north", "Main")
    way.breaks()
    try await x.rename(barn: "north", "East")
    way.works()
    await x.sendUnsent()
    #expect(try await x.waiting().isEmpty)
    #expect(try await sam.barn("north")?.name == "East")
  }

  @Test func aValueThatIsChangedBackAfterALostAnswerGoesOut() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.trouble("put_", .lost)
    try await x.rename(barn: "north", "Main")
    way.breaks()
    try await x.rename(barn: "north", "North")
    #expect(try await x.waiting().count == 1, "the server can have the other")
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barn("north")?.name == "North")
    #expect(try await x.waiting().isEmpty)
  }

  @Test func whatAnotherPersonSavedAfterALostSendIsNotUndone() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    try await sam.describe(barn: "north", "Red")
    // the send takes the text of Sam along, which the phone never showed
    way.trouble("put_", .lost)
    try await x.rename(barn: "north", "Main")
    way.breaks()
    try await x.rename(barn: "north", "East")
    way.works()
    await x.sendUnsent()
    let row = try #require(try await sam.barn("north"))
    #expect(row.name == "East" && row.description == "Red")
  }

  @Test func theAppEndsDuringASend() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.trouble("put_", .lost)
    try await x.rename(barn: "north", "Main")
    let y = try farm.restarted()
    #expect(try await y.waiting().count == 1)
    way.breaks()
    #expect(try await y.barn("north")?.name == "Main")
    way.works()
    await y.refresh()
    #expect(try await y.waiting().isEmpty)
    #expect(way.calls("put_").count == 1, "it had arrived")

    way.trouble("put_", .held)
    let save = Task { try await y.rename(barn: "south", "Field") }
    #expect(try await until { way.calls("put_").count == 2 })
    let z = try farm.restarted()
    way.go()
    _ = try await save.value
    way.works()
    #expect(try await sam.barn("south")?.name == "Field")
    #expect(try await z.waiting().count == 1)
    await z.refresh()
    #expect(try await z.waiting().isEmpty)
    #expect(way.calls("put_").count == 2)
  }

  // MARK: What holds back what

  @Test func oneBadRowStopsNothing() async throws {
    let x = farm.phone()
    for number in 1...200 {
      try await sam.barnDAO.put(
        Barn { ($0.id, $0.name) = ("b\(number)", "Barn \(number)") }
      )
    }
    _ = try await x.barnDAO.select()
    way.breaks()
    for number in 1...200 { try await x.describe(barn: "b\(number)", "Old") }
    way.trouble { message in
      message.name == "put_" && message.args[0]["id"] == "b3"
        ? .error(RemoteException(id: "foam.X", message: "Not this one."))
        : nil
    }
    await x.sendUnsent()
    let left = try await x.waiting()
    #expect(left.map(\.objId) == ["b3"])
    #expect(left.first?.reason == "Not this one.")
    #expect(
      try await sam.barnDAO.where(EQ(Barn.DESCRIPTION, "Old")).count() == 199
    )
  }

  @Test func afterFiveErrorsOfTheServerAPersonHasToLook() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    way.refuses("Broken.", id: "java.lang.NullPointerException")
    for _ in 1...4 { await x.sendUnsent() }
    #expect(try await x.waiting().first?.waitsFor == .CONNECTION)
    await x.sendUnsent()
    #expect(try await x.waiting().first?.waitsFor == .REFUSAL)
    #expect(try await x.waiting().first?.reason == "Broken.")
    await x.sendUnsent()
    #expect(way.calls("put_").count == 5)
  }

  @Test func withNoConnectionTheRoundEndsAtTheFirstFailure() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    try await x.rename(barn: "south", "Field")
    let before = way.calls.count
    await x.sendUnsent()
    #expect(way.calls.count == before + 1)
  }

  @Test func aNewRowGoesOutAfterTheNewRowThatItPointsAt() async throws {
    let x = farm.phone()
    _ = try await (x.barnDAO.select(), x.gateDAO.select())
    way.breaks()
    let barn = try await x.barnDAO.put(Barn { $0.name = "East" })
    let gate = try await x.gateDAO.put(
      Gate { ($0.barnId, $0.name) = (barn.id, "East gate") }
    )
    try await x.rename(barn: "north", "Main")
    way.trouble { message in
      message.name == "put_" && message.args[0]["id"] == .string(barn.id)
        ? .error(RemoteException(id: "foam.X", message: "")) : nil
    }
    await x.sendUnsent()
    #expect(try await x.waiting().map(\.objId) == [barn.id, gate.id])
    #expect(try await sam.barn("north")?.name == "Main")
    #expect(try await sam.gateDAO.find(gate.id) == nil)
    way.works()
    try await #require(try await x.waiting().first).sendAgain(x)
    #expect(try await until { try await x.waiting().isEmpty })
    #expect(try await sam.gateDAO.find(gate.id)?.barnId == barn.id)
  }

  @Test func newRowsThatPointAtEachOtherDoNotWaitForEver() async throws {
    let plain = farm.phone()
    let x = plain.with(EasyDAO(of: Link.self, daoKey: "linkDAO", saf: true))
    _ = try await x.links.select()
    way.breaks()
    for (id, to) in [("a", "b"), ("b", "c"), ("c", "a"), ("d", "d")] {
      try await x.links.put(
        Link { ($0[Link.ID_], $0[Link.TO]) = (id, to) }
      )
    }
    #expect(try await x.waiting().count == 4)
    way.works()
    await x.sendUnsent()
    #expect(try await x.waiting().isEmpty)
  }

  // MARK: Two people

  @Test func danaClosesTheGateAndSamRenamesIt() async throws {
    let x = farm.phone()
    var gate = try #require(try await x.gateDAO.find("g1"))
    way.breaks()
    gate.barnId = "south"
    try await x.gateDAO.put(gate)
    #expect(try await x.gateDAO.find("g1")?.barnId == "south")
    var other = try #require(try await sam.gateDAO.find("g1"))
    other.name = "Main gate"
    try await sam.gateDAO.put(other)
    way.works()
    await x.refresh()
    for x in [x, sam] {
      #expect(
        try await until {
          let gate = try await x.gateDAO.find("g1")
          return gate?.name == "Main gate" && gate?.barnId == "south"
        }
      )
    }
  }

  /// The same property, so a person decides.
  private func conflict() async throws -> (Context, UnsentChange) {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    var barn = try #require(try await x.barn("north"))
    (barn.name, barn.description) = ("Dana's", "Closed")
    try await x.barnDAO.put(barn)
    try await sam.rename(barn: "north", "Sam's")
    way.works()
    await x.refresh()
    let change = try #require(try await x.waiting().first)
    #expect(change.waitsFor == .CONFLICT && change.conflicts == ["name"])
    #expect(change.wanted["name"] == "Dana's")
    #expect(change.theirs["name"] == "Sam's")
    #expect(try await sam.barn("north")?.name == "Sam's", "not overwritten")
    #expect(try await x.barn("north")?.name == "Dana's", "not lost")
    await x.sendUnsent()
    #expect(try await x.waiting() == [change], "it waits for a person")
    #expect(way.calls("put_").count { $0.args[0]["id"] == "north" } == 0)
    return (x, change)
  }

  @Test func danaKeepsTheirOwnValue() async throws {
    let (x, change) = try await conflict()
    try await change.keepMine(x)
    #expect(try await x.waiting().isEmpty)
    let row = try #require(try await sam.barn("north"))
    #expect(row.name == "Dana's" && row.description == "Closed")
  }

  @Test func danaTakesTheValueOfSamAndTheRestStillGoesOut() async throws {
    let (x, change) = try await conflict()
    try await change.takeTheirs(x)
    #expect(try await x.waiting().isEmpty)
    for x in [x, sam] {
      #expect(
        try await until {
          let row = try await x.barn("north")
          return row?.name == "Sam's" && row?.description == "Closed"
        }
      )
    }
  }

  @Test func aValueThatCameLaterIsAskedAboutAgain() async throws {
    let (x, change) = try await conflict()
    try await sam.rename(barn: "north", "Newer")
    try await change.keepMine(x)
    let again = try #require(try await x.waiting().first)
    #expect(again.waitsFor == .CONFLICT && again.theirs["name"] == "Newer")
    #expect(try await sam.barn("north")?.name == "Newer")
    try await change.keepMine(x)
    #expect(try await x.waiting() == [again], "an old page decides nothing")
  }

  @Test func aConflictIsAskedAboutWithAConnectionToo() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    // the phone does not know this name yet
    try await sam.rename(barn: "north", "Sam's")
    try await x.rename(barn: "north", "Dana's")
    #expect(try await x.waiting().first?.waitsFor == .CONFLICT)
    #expect(try await sam.barn("north")?.name == "Sam's")
  }

  @Test func anOldRowThatIsPutBackIsAChange() async throws {
    let x = farm.phone()
    let old = try #require(try await x.barn("north"))
    try await x.rename(barn: "north", "Main")
    #expect(try await sam.barn("north")?.name == "Main")
    try await x.barnDAO.put(old)
    #expect(try await sam.barn("north")?.name == "North")
    way.breaks()
    try await x.rename(barn: "north", "Main")
    try await x.barnDAO.put(old)
    #expect(try await x.waiting().isEmpty, "taken back before it went out")
  }

  @Test func aRowThatThePhoneNeverHadIsAskedAbout() async throws {
    try await sam.describe(barn: "north", "Red")
    let x = farm.phone()
    way.breaks()
    try await x.barnDAO.put(
      Barn { ($0.id, $0.name) = ("north", "Dana's") }
    )
    way.works()
    await x.sendUnsent()
    #expect(try await x.waiting().first?.conflicts == ["name"])
    let there = try await sam.barn("north")
    #expect(there?.name == "North" && there?.description == "Red")
  }

  @Test func theSameChangeByTwoPeopleIsNoQuestion() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    try await sam.rename(barn: "north", "Main")
    way.works()
    await x.sendUnsent()
    #expect(try await x.waiting().isEmpty)
    #expect(way.calls("put_").isEmpty)
  }

  @Test func whatTheServerSetsItselfIsNoConflict() async throws {
    let x = farm.phone()
    way.onSave { row in
      var row = Barn(json: row)!
      row.created = Date()
      return row.json
    }
    try await x.rename(barn: "north", "Main")
    way.breaks()
    try await x.rename(barn: "north", "East")
    way.works()
    // Sam saves something else, and the server sets the time again
    var row = try #require(try await sam.barn("north"))
    (row.description, row.created) = ("Red", Date(timeIntervalSince1970: 9))
    try await sam.barnDAO.put(row)
    await x.sendUnsent()
    #expect(try await x.waiting().isEmpty)
    #expect(try await sam.barn("north")?.name == "East")
  }

  // MARK: Removed and changed

  @Test func aRowThatSomebodyRemovedDoesNotComeBackByItself() async throws {
    for keeps in [true, false] {
      let farm = Farm(), x = farm.phone()
      _ = try await x.barnDAO.select()
      farm.way.breaks()
      try await x.rename(barn: "north", "Main")
      await farm.way.server.remove("barnDAO", "north")
      farm.way.works()
      await x.refresh()
      let change = try #require(try await x.waiting().first)
      #expect(change.waitsFor == .REMOVED_ROW)
      #expect(try await x.barn("north")?.name == "Main", "still in sight")
      #expect(try await farm.sam.barn("north") == nil)
      if keeps {
        try await change.keepMine(x)
        #expect(try await farm.sam.barn("north")?.name == "Main")
      } else {
        try await change.takeTheirs(x)
        #expect(try await until { try await x.barn("north") == nil })
        #expect(try await farm.sam.barn("north") == nil)
      }
      #expect(try await x.waiting().isEmpty)
    }
  }

  @Test func newWorkIsNotRemovedWithoutAQuestion() async throws {
    for keeps in [true, false] {
      let farm = Farm(), x = farm.phone()
      let north = try #require(try await x.barn("north"))
      farm.way.breaks()
      try await x.barnDAO.remove(north)
      #expect(try await x.barn("north") == nil)
      try await farm.sam.describe(barn: "north", "Red")
      farm.way.works()
      await x.refresh()
      let change = try #require(try await x.waiting().first)
      #expect(change.waitsFor == .CHANGED_ROW)
      #expect(change.conflicts == ["description"])
      #expect(try await x.barn("north") == nil)
      #expect(try await farm.sam.barn("north") != nil)
      if keeps {
        try await change.keepMine(x)
        #expect(try await farm.sam.barn("north") == nil)
      } else {
        try await change.takeTheirs(x)
        #expect(
          try await until { try await x.barn("north")?.description == "Red" }
        )
        #expect(try await farm.sam.barn("north") != nil)
      }
      #expect(try await x.waiting().isEmpty)
    }
  }

  @Test func aRemovalAsksNothingWhenOnlyTheServerChangedTheRow() async throws {
    let x = farm.phone()
    let north = try #require(try await x.barn("north"))
    way.breaks()
    try await x.barnDAO.remove(north)
    var row = try #require(try await sam.barn("north"))
    row.created = Date()
    try await sam.barnDAO.put(row)
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barn("north") == nil)
    #expect(try await x.waiting().isEmpty)
  }

  @Test func aNewRowThatWasNeverSentIsRemovedOnThePhone() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.trouble("find_", .error(noConnection))
    let new = try await x.barnDAO.put(Barn { $0.name = "East" })
    try await x.barnDAO.remove(new)
    #expect(try await x.waiting().isEmpty)
    #expect(try await x.barn(new.id) == nil)
  }

  @Test func aNewRowWhoseAnswerGotLostIsRemovedOnTheServer() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.trouble("put_", .lost)
    let new = try await x.barnDAO.put(Barn { $0.name = "East" })
    #expect(try await sam.barn(new.id) != nil)
    way.breaks()
    try await x.barnDAO.remove(new)
    #expect(try await x.waiting().first?.isRemoval == true)
    #expect(try await x.barn(new.id) == nil)
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barn(new.id) == nil)
    #expect(try await x.waiting().isEmpty)
  }

  // MARK: An edit during a send

  @Test func onlyWhatChangedDuringASendGoesOnAfterIt() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    try await sam.rename(barn: "north", "Sam's")
    way.onSave { row in
      var row = Barn(json: row)!
      row.created = Date(timeIntervalSince1970: 5)
      return row.json
    }
    way.trouble("put_", .held)
    let first = Task { try await x.describe(barn: "north", "Closed") }
    #expect(try await until { way.calls("put_").count == 1 })
    // the phone never saw the name that Sam gave it
    #expect(try await x.barn("north")?.name == "North")
    let north = try #require(try await x.barn("north"))
    var edited = north
    edited.description = "Closed, and locked"
    let second = Task { [edited] in
      try await x.barnDAO.put(edited)
    }
    #expect(
      try await until {
        try await x.waiting().first?.wanted["description"]
          == "Closed, and locked"
      }
    )
    way.go()
    _ = try await (first.value, second.value)
    let row = try #require(try await sam.barn("north"))
    #expect(row.name == "Sam's" && row.description == "Closed, and locked")
    #expect(
      way.calls("put_").last?.args[0]["created"] == 5000,
      "the edit goes on the row that the server answered"
    )
    #expect(try await x.waiting().isEmpty)
    #expect(try await x.barn("north") == row)
  }

  // MARK: The copy

  @Test func aFillingKeepsWhatWaits() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    try await sam.barnDAO.put(Barn { ($0.id, $0.name) = ("west", "West") })
    await x.refresh()
    way.breaks()
    let new = try await x.barnDAO.put(Barn { $0.name = "East" })
    try await x.describe(barn: "north", "Closed")
    try await x.rename(barn: "west", "Field")
    try await x.barnDAO.remove(#require(try await x.barn("south")))
    try await sam.rename(barn: "north", "Main")
    await way.server.remove("barnDAO", "west")
    // rows arrive, and nothing can be sent
    way.trouble { message in
      message.name == "find_" ? .error(noConnection) : nil
    }
    await x.refresh()
    #expect(
      Set(try await x.barnDAO.select().map(\.name)) == ["Main", "Field", "East"]
    )
    #expect(try await x.barn("north")?.description == "Closed")
    #expect(try await x.barn(new.id) != nil)
    let y = try farm.restarted()
    way.breaks()
    #expect(try await y.barnDAO.count() == 3)
  }

  @Test func anOlderRowOfTheServerDoesNotHideAChange() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    way.trouble("find_", .error(noConnection))
    try await x.barnDAO.cmd("PURGE_CMD")
    #expect(try await until { way.calls("select_").count == 2 })
    #expect(try await x.barnDAO.select().map(\.name) == ["Main", "South"])
  }

  // MARK: Whose changes

  @Test func signingOutKeepsTheChangesForTheSamePersonOnly() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    x.storage.clear()
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barn("north")?.name == "North", "they signed out")

    let other = farm.phone(userId: 8)
    #expect(try await other.waiting().isEmpty)
    #expect(try await other.barn("north")?.name == "North")
    await other.refresh()
    #expect(try await sam.barn("north")?.name == "North")

    let nobody = farm.phone(userId: nil)
    #expect(try await nobody.waiting().isEmpty)

    let again = farm.phone()
    #expect(try await again.waiting().count == 1)
    await again.refresh()
    #expect(try await sam.barn("north")?.name == "Main")
  }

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

  @Test func aSessionOfSomebodyElseSendsNothing() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    let stranger = Stranger(server: way.server)
    let y = Context(
      box: stranger,
      models: Context.served,
      storage: x.storage
    ).with(EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: true, saf: true))
    await y.sendUnsent()
    #expect(try await y.waiting().count == 1)
    #expect(try await sam.barn("north")?.name == "North")
  }

  @Test func withNobodySignedInASaveNeedsAConnection() async throws {
    let x = farm.phone(userId: nil)
    let y = x.with(
      "barnDAO",
      StoreAndForwardDAO<Barn>(
        delegate: ClientDAO(daoKey: "barnDAO", box: way),
        daoKey: "barnDAO",
        x: x
      )
    )
    #expect(!y.barnDAO.traits.contains(.saf))
    way.breaks()
    await #expect(throws: URLError.self) {
      try await y.barnDAO.put(Barn { ($0.id, $0.name) = ("north", "Main") })
    }
  }

  // MARK: What needs a connection

  @Test func aNewRowWithANumberNeedsAConnection() async throws {
    let x = farm.phone()
    _ = try await x.horseDAO.select()
    way.breaks()
    for name in ["Ivy", "Max"] {
      await #expect(throws: URLError.self) {
        try await x.horseDAO.put(Horse { $0.name = name })
      }
    }
    #expect(try await x.waiting().isEmpty)
    #expect(try await x.horseDAO.count() == 1)
    var bo = try #require(try await x.horseDAO.find(1))
    bo.name = "Bob"
    try await x.horseDAO.put(bo)
    #expect(try await x.waiting().map(\.objId) == ["1"])
    way.works()
    try await x.horseDAO.put(Horse { $0.name = "Ivy" })
    try await x.horseDAO.put(Horse { $0.name = "Max" })
    await x.sendUnsent()
    #expect(
      try await sam.horseDAO.select().map(\.name) == ["Bob", "Ivy", "Max"]
    )
  }

  @Test func aNewRowWhoseIdIsTypedNeedsAConnection() async throws {
    let x = farm.phone().with(
      EasyDAO(of: Currency.self, daoKey: "currencyDAO", cache: true, saf: true)
    )
    _ = try await x.currencyDAO.select()
    way.breaks()
    await #expect(throws: URLError.self) {
      try await x.currencyDAO.put(Currency { $0.id = "CAD" })
    }
    #expect(try await x.waiting().isEmpty)
  }

  @Test func removeAllAndCommandsNeedAConnection() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    await #expect(throws: URLError.self) { try await x.barnDAO.removeAll() }
    await #expect(throws: URLError.self) { try await x.barnDAO.cmd("OTHER") }
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barnDAO.count() == 2)
    #expect(try await x.barnDAO.count() == 2)
  }

  // MARK: By itself

  @Test func aChangeGoesOutByItselfAfterATime() async throws {
    let x = farm.phone()
    x.sender?.pause = .milliseconds(5)
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    #expect(try await until { way.calls("getCurrentSubject").count >= 3 })
    way.works()
    #expect(try await until { try await x.waiting().isEmpty })
    #expect(try await sam.barn("north")?.name == "Main")
  }

  @Test func aSaveTakesTheOthersAlong() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    way.works()
    try await x.rename(barn: "south", "Field")
    #expect(try await until { try await x.waiting().isEmpty })
    #expect(try await sam.barn("north")?.name == "Main")
  }

  @Test func aListenerHearsOfAChangeThatWasSent() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    try await sam.describe(barn: "north", "Red")
    way.works()
    await x.sendUnsent()
    // no filling: only the answer of the server tells it
    #expect(
      try await until { try await x.barn("north")?.description == "Red" }
    )
  }

  @Test func theRulesOfTheAppAreAppliedWhenAChangeGoesOut() async throws {
    struct Loud: ProxyDAO {
      var delegate: any DAO<Barn>
      func put(_ barn: Barn) async throws -> Barn {
        var barn = barn
        barn.name = barn.name.uppercased()
        return try await delegate.put(barn)
      }
    }
    let plain = farm.phone()
    let x = Context(box: way, models: Context.served, storage: plain.storage)
      .with("barnDAO", Loud(delegate: ClientDAO(daoKey: "barnDAO", box: way)))
      .with(EasyDAO(of: Barn.self, daoKey: "barnDAO", saf: true))
    way.breaks()
    try await x.barnDAO.put(Barn { $0.name = "East" })
    way.works()
    await x.sendUnsent()
    #expect(try await sam.barnDAO.where(EQ(Barn.NAME, "EAST")).count() == 1)
  }

  // MARK: The file outlives the app

  @Test func whatThisAppCannotReadIsNeverThrownAway() async throws {
    let x = farm.phone()
    _ = try await x.barnDAO.select()
    way.breaks()
    try await x.rename(barn: "north", "Main")
    let y = try farm.restarted()
    let folder = y.storage.unsentChanges(of: farm.owner)
    try folder.append(
      Data(
        """
        p({"class":"foam.dao.UnsentChange","id":"barnDAO/south",\
        "daoKey":"barnDAO","objId":"south",\
        "before":{"id":"south","color":"red"},\
        "wanted":{"id":"south","color":"blue"}})
        p({"class":"foam.dao.UnsentChange","id":"cowDAO/1",\
        "daoKey":"cowDAO","objId":"1",\
        "before":{"id":1,"name":"Ada"},"wanted":{"id":1,"name":"Eva"}})
        no change of this app
        p({"class":"foam.dao.UnsentChange","id":"torn
        """.utf8
      ),
      to: "unsent"
    )
    way.works()
    await y.sendUnsent()
    #expect(try await sam.barn("north")?.name == "Main")
    let left = try await y.waiting()
    #expect(left.count == 3)
    #expect(left.allSatisfy { $0.waitsFor == .ANOTHER_VERSION })
    #expect(left.contains { $0.line == "no change of this app" })
    // the file is written again, and they are still there
    let text = try String(contentsOf: folder.file("unsent"), encoding: .utf8)
    #expect(text.contains("no change of this app") && text.contains("Eva"))
    for change in left { try await change.giveUp(y) }
    #expect(try await y.waiting().isEmpty)
  }

  @Test func aPermissionIsKnownWithNoConnection() async throws {
    let farm = Farm(), x = farm.phone()
    #expect(try await x.check("barn.create"))
    farm.way.breaks()
    #expect(try await farm.restarted().check("barn.create"))
    await #expect(throws: URLError.self) {
      try await x.check("barn.remove.north")
    }
    // an app whose DAOs all need a connection asks each time
    let plain = Context(box: farm.way, storage: x.storage)
    await #expect(throws: URLError.self) {
      try await plain.check("barn.create")
    }
  }
}

/// A box that says that Dana is signed in, over a session of somebody else.
private struct Stranger: Box {
  let server: MemoryBox
  let userId: Int? = Farm.dana
  func send(_ message: RPCMessage) async throws -> JSON {
    message.name == "getCurrentSubject"
      ? ["user": ["id": 99]] : try await server.send(message)
  }
}

/// A row that points at another one of its own DAO.
private struct Link: FObject {
  static let classInfo = ClassInfo(
    id: "test.Link",
    label: "Link",
    instances: ["test.Link"]
  )
  static let ID_ = Property(
    "id",
    of: classInfo,
    value: "",
    visibility: Visibility(create: .HIDDEN)
  )
  static let TO = Property(
    "to",
    of: classInfo,
    value: "",
    view: .reference(daoKey: "linkDAO")
  )
  static let properties: [any PropertyInfo] = [ID_, TO]
  var instance_: Instance
  init(instance_: Instance) { self.instance_ = instance_ }
}

extension Context {
  fileprivate var links: any DAO<Link> { dao("linkDAO") }
}
