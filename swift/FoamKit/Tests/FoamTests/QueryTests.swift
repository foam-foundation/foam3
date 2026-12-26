/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import Testing
@testable import Foam

/// A stall with a value of each kind that a query compares.
struct Stall: FObject {
  static let classInfo = ClassInfo(
    id: "test.Stall",
    label: "Stall",
    instances: ["test.Stall"]
  )
  static let ID_ = Property<Int>("id", of: classInfo, value: 0)
  static let NAME = Property<String>(
    "name",
    shortName: "n",
    of: classInfo,
    value: ""
  )
  static let SIZE = Property<Int>("size", of: classInfo, value: 4)
  static let PRICE = Property<Double>("price", of: classInfo, value: 0)
  static let CLEANED = Property<Date?>("cleaned", of: classInfo, value: nil)
  static let MOOD = Property<Mood>("mood", of: classInfo, value: .CALM)
  static let IS_OPEN = Property<Bool>("isOpen", of: classInfo, value: false)
  static let TOOLS = Property<[String]>("tools", of: classInfo, value: [])
  static let properties: [any PropertyInfo] = [
    ID_, NAME, SIZE, PRICE, CLEANED, MOOD, IS_OPEN, TOOLS
  ]
  var instance_: Instance
}

/// Every DAO that answers a query on the phone, with the same rows. All of them
/// must give the same answers.
enum Answering: CaseIterable {
  case MDAO, JDAO, CachingDAO, clientOfAServer

  func dao(_ rows: [Stall] = threeStalls) async throws -> any DAO<Stall> {
    switch self {
    case .MDAO: Foam.MDAO(rows)
    case .JDAO: try await fromAFile(rows)
    case .CachingDAO:
      Foam.CachingDAO(
        src: ClientDAO(
          daoKey: "stallDAO",
          box: Connection(MemoryBox(["stallDAO": rows]))
        )
      )
    case .clientOfAServer:
      ClientDAO(daoKey: "stallDAO", box: MemoryBox(["stallDAO": rows]))
    }
  }
}

/// The rows were written by one JDAO, and another one reads them.
private func fromAFile(_ rows: [Stall]) async throws -> any DAO<Stall> {
  let folder = TemporaryFolder()
  let first = Foam.JDAO<Stall>(filename: "stallDAO", storage: folder.storage)
  for row in rows { try await first.put(row) }
  return Kept(
    delegate: Foam.JDAO(filename: "stallDAO", storage: folder.another),
    folder: folder
  )
}

/// Keeps the folder of a DAO as long as the DAO.
private struct Kept: ProxyDAO {
  var delegate: any DAO<Stall>
  let folder: TemporaryFolder
}

func day(_ n: Double) -> Date { Date(timeIntervalSince1970: n * 86400) }

/// The size of the second and the third one is not set, so it is the default.
let threeStalls = [
  Stall {
    $0[Stall.ID_] = 1; $0[Stall.NAME] = "Oak"; $0[Stall.SIZE] = 9
    $0[Stall.PRICE] = 2.5; $0[Stall.CLEANED] = day(3)
    $0[Stall.MOOD] = .CROSS; $0[Stall.IS_OPEN] = true
    $0[Stall.TOOLS] = ["broom", "Fork"]
  },
  Stall {
    $0[Stall.ID_] = 2; $0[Stall.NAME] = "elm"; $0[Stall.PRICE] = 1.5
    $0[Stall.CLEANED] = day(1)
  },
  Stall {
    $0[Stall.ID_] = 10; $0[Stall.NAME] = "Fir"; $0[Stall.TOOLS] = ["fork"]
  }
]

/// Lets only cheap stalls be read, also in a query.
private struct CheapStalls: ProxyDAO {
  var delegate: any DAO<Stall>

  func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Foam.Predicate?
  ) async throws -> S where S.Of == Stall {
    try await delegate.where(LT(Stall.PRICE, 2)).select_(
      sink,
      skip: skip,
      limit: limit,
      order: order,
      predicate: predicate
    )
  }
}

/// A sink of the app: no server has it.
private struct Names: Sink {
  var all = ""
  mutating func put(_ stall: Stall) { all += stall[Stall.NAME] + " " }
}

@Suite struct QueryTests {
  /// A row has the ordinal of an enum as a text, and a query has the number.
  @Test func aTextIsComparedWithANumberAsANumber() {
    #expect(JSON.int(9) < "10" && !("10" < JSON.int(9)))
  }

  @Test(arguments: Answering.allCases)
  func aPredicateGivesTheRowsThatMatch(_ kind: Answering) async throws {
    let dao = try await kind.dao()
    func ids(_ predicate: Foam.Predicate) async throws -> [Int] {
      try await dao.where(predicate).select().map { $0[Stall.ID_] }
    }
    #expect(try await ids(EQ(Stall.NAME, "Oak")) == [1])
    #expect(try await ids(EQ(Stall.SIZE, 4)) == [2, 10], "4 is the default")
    #expect(try await ids(NEQ(Stall.SIZE, 4)) == [1])
    #expect(try await ids(EQ(Stall.MOOD, .CALM)) == [2, 10])
    #expect(try await ids(EQ(Stall.CLEANED, day(1))) == [2])
    #expect(try await ids(EQ(Stall.IS_OPEN, true)) == [1])
    #expect(try await ids(LT(Stall.CLEANED, day(3))) == [2, 10])
    #expect(try await ids(LTE(Stall.CLEANED, day(1))) == [2, 10])
    #expect(
      try await ids(LT(Stall.CLEANED, day(-1))) == [10],
      "no date comes before every date"
    )
    #expect(try await ids(GT(Stall.PRICE, 1.5)) == [1])
    #expect(try await ids(GTE(Stall.PRICE, 1.5)) == [1, 2])
    #expect(try await ids(GT(Stall.NAME, "Oak")) == [2], "capitals first")
    #expect(try await ids(IN(Stall.ID_, [2, 10, 77])) == [2, 10])
    #expect(try await ids(IN(Stall.CLEANED, [day(1)])) == [2])
    #expect(try await ids(IN(Stall.MOOD, [.CROSS])) == [1])
    #expect(try await ids(CONTAINS_IC(Stall.NAME, "O")) == [1])
    #expect(try await ids(CONTAINS_IC(Stall.TOOLS, "fork")) == [1, 10])
    #expect(try await ids(HAS(Stall.CLEANED)) == [1, 2])
    #expect(try await ids(NOT(HAS(Stall.CLEANED))) == [10])
    #expect(
      try await ids(OR(EQ(Stall.ID_, 1), EQ(Stall.ID_, 10))) == [1, 10]
    )
    #expect(
      try await ids(AND(EQ(Stall.SIZE, 4), HAS(Stall.CLEANED))) == [2]
    )
    #expect(try await ids(EQ(Stall.TOOLS, ["fork"])) == [10])
    #expect(
      try await ids(EQ(Stall.untypedID, "10")) == [10],
      "a screen asks for a row by its key"
    )
  }

  @Test(arguments: Answering.allCases)
  func aListIsAskedWhetherItHasAValue(_ kind: Answering) async throws {
    let dao = try await kind.dao()
    func ids(_ arg1: JSON, _ arg2: JSON) async throws -> [Int] {
      try await dao.where(
        Predicate(json: [
          "class": "foam.mlang.predicate.In", "arg1": arg1, "arg2": arg2
        ])
      ).select().map { $0[Stall.ID_] }
    }
    let text = { (text: JSON) -> JSON in
      ["class": "foam.mlang.Constant", "value": text]
    }
    #expect(try await ids(text("fork"), Stall.TOOLS.json) == [10])
    #expect(try await ids(Stall.TOOLS.json, text(["Fork", "x"])) == [1])
    #expect(try await ids(Stall.TOOLS.json, text("fork")) == [10])
    #expect(
      try await ids(Stall.NAME.json, text("an Oak tree")) == [1],
      "a part of a text"
    )
  }

  @Test(arguments: Answering.allCases)
  func aPredicateThatNobodyKnowsIsAnError(_ kind: Answering) async throws {
    let unknown = Predicate(json: ["class": "foam.mlang.predicate.RegExp"])
    let dao = try await kind.dao()
    for predicate in [unknown, NOT(unknown), AND(unknown)] {
      await #expect(throws: (any Error).self) {
        try await dao.where(predicate).select()
      }
      await #expect(throws: (any Error).self) {
        try await dao.where(predicate).removeAll()
      }
    }
    #expect(try await dao.count() == 3)
  }

  @Test(arguments: Answering.allCases)
  func rowsAreSortedAndCut(_ kind: Answering) async throws {
    let dao = try await kind.dao()
    func ids(_ dao: any DAO<Stall>) async throws -> [Int] {
      try await dao.select().map { $0[Stall.ID_] }
    }
    #expect(try await ids(dao) == [1, 2, 10], "by the number of the id")
    #expect(try await ids(dao.orderBy(Stall.NAME)) == [10, 1, 2])
    #expect(try await ids(dao.orderBy(DESC(Stall.NAME))) == [2, 1, 10])
    #expect(
      try await ids(dao.orderBy(Stall.CLEANED)) == [10, 2, 1],
      "no date comes first"
    )
    #expect(
      try await ids(dao.orderBy(DESC(Stall.SIZE))) == [1, 2, 10],
      "equal ones by their id"
    )
    #expect(try await ids(dao.orderBy(Stall.NAME).skip(1).limit(1)) == [1])
    #expect(try await ids(dao.limit(1).skip(1)) == [2])
    #expect(try await ids(dao.limit(2).limit(5)) == [1, 2])
    #expect(try await ids(dao.skip(5)) == [])
    #expect(
      try await ids(dao.orderBy(Stall.ID_).orderBy(DESC(Stall.ID_)))
        == [10, 2, 1],
      "the last order counts"
    )
    let sizeThenPrice = Order(json: [
      "class": "foam.mlang.order.ThenBy", "head": Stall.SIZE.json,
      "tail": Stall.PRICE.json
    ])
    #expect(try await ids(dao.orderBy(sizeThenPrice)) == [10, 2, 1])
    await #expect(throws: (any Error).self) {
      try await dao.orderBy(Order(json: ["class": "a.B"])).select()
    }
  }

  @Test(arguments: Answering.allCases)
  func aSinkTakesTheRowsOfTheQuery(_ kind: Answering) async throws {
    let dao = try await kind.dao(), small = dao.where(EQ(Stall.SIZE, 4))
    let none = dao.where(EQ(Stall.ID_, 77))
    #expect(try await small.count() == 2)
    #expect(try await dao.limit(1).count() == 1)
    #expect(try await dao.select(Sum(Stall.SIZE)).value == 17)
    #expect(try await small.select(Sum(Stall.PRICE)).value == 1.5)
    #expect(try await dao.select(Max(Stall.SIZE)).value == 9)
    #expect(try await dao.select(Max(Stall.NAME)).value == "elm")
    #expect(try await dao.select(Max(Stall.CLEANED)).value == day(3))
    #expect(try await dao.select(Max(Stall.MOOD)).value == .CROSS)
    #expect(try await dao.select(Min(Stall.PRICE)).value == 0)
    #expect(try await dao.select(Min(Stall.CLEANED)).value == day(1))
    #expect(try await none.select(Max(Stall.SIZE)).value == nil)
    let average = try await dao.select(Average(Stall.SIZE))
    #expect(abs(average.value - 17.0 / 3) < 0.0001 && average.count == 3)
    #expect(try await none.select(Average(Stall.SIZE)).value == 0)
    #expect(try await dao.select(Names()).all == "Oak elm Fir ")
  }

  @Test(arguments: Answering.allCases)
  func aSinkInAGroupTakesTheRowsOfTheGroup(_ kind: Answering) async throws {
    let dao = try await kind.dao()
    let prices = try await dao.select(GroupBy(Stall.SIZE, Sum(Stall.PRICE)))
    #expect(prices.groups.mapValues(\.value) == ["9": 2.5, "4": 1.5])
    let moods = try await dao.select(GroupBy(Stall.MOOD, Count()))
    #expect(moods.groups.mapValues(\.value) == ["CROSS": 1, "CALM": 2])
    let tools = try await dao.select(GroupBy(Stall.TOOLS, ArraySink()))
    #expect(
      tools.groups.mapValues { $0.array.map { $0[Stall.ID_] } }
        == ["broom": [1], "Fork": [1], "fork": [10]]
    )
    let both = try await dao.select(
      GroupBy(Stall.SIZE, GroupBy(Stall.IS_OPEN, Max(Stall.ID_)))
    )
    #expect(both.groups["9"]?.groups["true"]?.value == 1)
    #expect(both.groups["4"]?.groups["false"]?.value == 10)
    let names = try await dao.select(GroupBy(Stall.SIZE, Names()))
    #expect(names.groups["4"]?.all == "elm Fir ")
  }

  @Test(arguments: Answering.allCases)
  func aDecoratorAlsoWorksInASearch(_ kind: Answering) async throws {
    let cheap = CheapStalls(delegate: try await kind.dao())
    #expect(try await cheap.count() == 2)
    #expect(
      try await cheap.where(HAS(Stall.CLEANED)).limit(5).select().map {
        $0[Stall.ID_]
      } == [2]
    )
    #expect(
      try await cheap.orderBy(DESC(Stall.ID_)).skip(1).select(Names()).all
        == "elm "
    )
  }

  @Test(arguments: Answering.allCases)
  func removeAllRemovesTheRowsOfTheQueryAndNoOther(_ kind: Answering)
    async throws
  {
    let dao = try await kind.dao()
    try await dao.where(EQ(Stall.SIZE, 4)).orderBy(DESC(Stall.ID_)).limit(1)
      .removeAll()
    #expect(try await dao.select().map { $0[Stall.ID_] } == [1, 2])
    try await dao.removeAll()
    #expect(try await dao.count() == 0)
  }

  @Test(arguments: Answering.allCases)
  func aRowIsFoundChangedAndRemoved(_ kind: Answering) async throws {
    let dao = try await kind.dao()
    var stall = try #require(try await dao.find(10))
    #expect(try await dao.find("10") == stall, "a screen has it as a text")
    #expect(try await dao.where(EQ(Stall.SIZE, 9)).find(10) == nil)
    stall[Stall.NAME] = "Larch"
    #expect(try await dao.put(stall) == stall)
    #expect(try await dao.find(10)?[Stall.NAME] == "Larch")
    try await dao.remove(stall)
    try await dao.remove(stall)
    #expect(try await dao.find(10) == nil)
    #expect(try await dao.count() == 2)
  }

  @Test(.timeLimit(.minutes(1)), arguments: Answering.allCases)
  func aListenerHearsEachChange(_ kind: Answering) async throws {
    let dao = try await kind.dao()
    var stall = threeStalls[1]
    stall[Stall.NAME] = "Yew"
    #expect(try await dao.count() == 3)  // a copy is filled
    var events = dao.where(EQ(Stall.ID_, stall[Stall.ID_])).listen()
      .makeAsyncIterator()
    #expect(try await events.next() == .reset)
    try await dao.put(stall)
    #expect(try await events.next() == .put(stall.json))
    try await dao.remove(stall)
    #expect(try await events.next() == .remove(stall.json))
  }
}
