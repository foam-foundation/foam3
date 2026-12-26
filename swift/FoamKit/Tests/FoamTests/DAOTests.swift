/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import Testing
@testable import Foam

struct NoName: Error {}

/// The decorator of an app: nobody saves a stall with no name.
struct OnlyNamedStalls: ProxyDAO {
  var delegate: any DAO<Stall>
  func put(_ stall: Stall) async throws -> Stall {
    guard !stall[Stall.NAME].isEmpty else { throw NoName() }
    return try await delegate.put(stall)
  }
}

/// A box that gives old answers, over a server that has newer rows.
private struct Cached: Box {
  let old: MemoryBox, server: MemoryBox
  var live: any Box { server }
  func send(_ message: RPCMessage) async throws -> JSON {
    try await (message.isRead ? old : server).send(message)
  }
}

struct ContextTests {
  private let box = MemoryBox(["stallDAO": threeStalls])

  @Test func aDAOThatWasPutThereIsUsedAndTheOthersStay() async throws {
    let plain = Context(box: box, models: ["barnDAO": Note.self])
    let x = plain.with(
      "stallDAO",
      OnlyNamedStalls(delegate: plain.dao("stallDAO"))
    )
    let dao: any DAO<Stall> = x.dao("stallDAO")
    await #expect(throws: NoName.self) { try await dao.put(Stall()) }
    #expect(try await dao.count() == 3, "what it does not change passes on")
    #expect(x.models.keys.sorted() == ["barnDAO", "stallDAO"])
    try await (plain.dao("stallDAO") as any DAO<Stall>).put(Stall())
    #expect(try await dao.count() == 4, "the first context has no decorator")
  }

  @Test func liveGoesThroughTheDecoratorsAndPastTheCopies() async throws {
    let newer = Stall {
      $0 = threeStalls[0]; $0[Stall.NAME] = "New"
    }
    let server = MemoryBox(["stallDAO": [newer]])
    let plain = Context(box: Cached(old: box, server: server))
    let x = plain.with(
      "stallDAO",
      OnlyNamedStalls(delegate: plain.dao("stallDAO"))
    )
    let dao: any DAO<Stall> = x.dao("stallDAO"),
      live: any DAO<Stall> = x.live.dao("stallDAO")
    #expect(try await dao.find(1)?[Stall.NAME] == "Oak")
    #expect(try await live.find(1)?[Stall.NAME] == "New")
    #expect(try await live.where(EQ(Stall.ID_, 1)).count() == 1)
    #expect(
      try await dao.where(HAS(Stall.NAME)).live.select().map {
        $0[Stall.NAME]
      } == ["New"],
      "a query has a live one too"
    )
    await #expect(throws: NoName.self) { try await live.put(Stall()) }
  }

  /// An app can have the full model of a row where a screen reads only a part
  /// of it.
  @Test func aDAOOfAnotherClassIsAdapted() async throws {
    let own = MDAO(threeStalls)
    let x = Context(box: box).with(
      "stallDAO",
      OnlyNamedStalls(delegate: own)
    )
    let rows: any DAO<UntypedRow> = x.dao("stallDAO")
    let name = Property<String>("name", of: UntypedRow.classInfo, value: "")
    #expect(try await rows.where(EQ(name, "elm")).select().count == 1)
    #expect(try await rows.select(Max(name)).value == "elm")
    var row = try #require(try await rows.live.find(10))
    row[name] = ""
    await #expect(throws: NoName.self) { try await rows.put(row) }
    row[name] = "Larch"
    try await rows.put(row)
    #expect(try await own.find(10)?[Stall.TOOLS] == ["fork"])
    #expect(try await own.find(10)?[Stall.NAME] == "Larch")
    try await rows.remove(row)
    #expect(try await own.count() == 2)
    try await rows.where(EQ(name, "elm")).removeAll()
    #expect(try await own.count() == 1)
  }
}

struct ClientDAOTests {
  @Test func removeAllAndCmdAreTheMessagesOfFoam3() async throws {
    let server = Server(.success(.null), .success("done"))
    let dao = ClientDAO<Stall>(daoKey: "stallDAO", box: server)
    try await dao.where(EQ(Stall.ID_, 1)).limit(2).removeAll()
    #expect(try await dao.cmd("PURGE_CMD") == "done")
    let asked = await server.asked
    #expect(asked.map(\.name) == ["removeAll_", "cmd_"])
    #expect(asked.allSatisfy { !$0.isRead })
    #expect(
      asked[0].args == [0, 2, .null, EQ(Stall.ID_, 1).json]
    )
    #expect(asked[1].args == ["PURGE_CMD"])
  }

  @Test func theAnswerOfTheServerIsReadIntoTheSink() async throws {
    // as Java writes them: short names, a date with its class, no empty value
    let server = Server(
      .success([
        "class": "foam.mlang.sink.GroupBy",
        "groups": ["4": ["class": "foam.mlang.sink.Count", "v": 2]],
        "groupKeys": [4]
      ]),
      .success([
        "class": "foam.mlang.sink.Max",
        "value": ["class": "__Timestamp__", "value": 86_400_000]
      ]),
      .success([
        "class": "foam.mlang.sink.Min",
        "value": ["class": "test.Mood", "ordinal": 1]
      ]),
      .success(["class": "foam.mlang.sink.Sum"])
    )
    let dao = ClientDAO<Stall>(daoKey: "stallDAO", box: server)
    let sizes = try await dao.select(GroupBy(Stall.SIZE, Count()))
    #expect(sizes.groups.mapValues(\.value) == ["4": 2])
    #expect(try await dao.select(Max(Stall.CLEANED)).value == day(1))
    #expect(try await dao.select(Min(Stall.MOOD)).value == .CROSS)
    #expect(try await dao.select(Sum(Stall.SIZE)).value == 0)
    let sent = try #require(await server.asked.first).args[0]
    #expect(sent["class"] == "foam.mlang.sink.GroupBy")
    #expect(sent["arg1"] == Stall.SIZE.json)
    #expect(sent["arg2"]["class"] == "foam.mlang.sink.Count")
  }
}

struct SequenceNumberDAOTests {
  private func new(_ name: String) -> Stall { Stall { $0[Stall.NAME] = name } }

  @Test func aNewRowGetsTheNumberAfterTheHighestOne() async throws {
    let rows = MDAO(threeStalls), dao = SequenceNumberDAO(delegate: rows)
    let yew = try await dao.put(new("Yew"))
    #expect(yew[Stall.ID_] == 11)
    try await dao.remove(yew)
    #expect(try await dao.put(new("Ash"))[Stall.ID_] == 12, "never twice")
    try await dao.put(Stall { $0[Stall.ID_] = 20 })
    #expect(try await dao.put(new("Box"))[Stall.ID_] == 21)
    #expect(try await rows.count() == 6)
  }

  @Test func rowsThatComeTogetherGetDifferentNumbers() async throws {
    let dao = SequenceNumberDAO(delegate: MDAO<Stall>())
    try await withThrowingTaskGroup { group in
      for n in 1...20 {
        group.addTask { try await dao.put(self.new("\(n)")) }
      }
      try await group.waitForAll()
    }
    #expect(try await dao.select().map { $0[Stall.ID_] } == Array(1...20))
  }

  @Test func anotherPropertyCanHaveTheNumber() async throws {
    let dao = SequenceNumberDAO(
      delegate: MDAO(threeStalls),
      property: Stall.SIZE
    )
    let stall = Stall {
      $0[Stall.ID_] = 3; $0[Stall.SIZE] = 0
    }
    #expect(try await dao.put(stall)[Stall.SIZE] == 10)
  }

  @Test func aRowWithATextForItsIdGetsARandomOne() async throws {
    let dao = GUIDDAO(delegate: MDAO<Note>())
    #expect(try await !dao.put(Note()).id.isEmpty)
    #expect(try await dao.put(Note { $0.id = "a" }).id == "a")
    #expect(try await dao.count() == 2)
  }
}
