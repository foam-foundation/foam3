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
    let folder = x.storage.unsentChanges(of: 7).folder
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
}
