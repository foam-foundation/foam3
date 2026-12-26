/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import FarmModel
import Foam
import Foundation
import Testing
@testable import FoamUI

/// A model with no text to search in, and values with no field of their own.
private struct Tally: FObject, Identifiable {
  static let classInfo = ClassInfo(
    id: "test.Tally",
    label: "Tally",
    instances: ["test.Tally"]
  )
  static let ID_ = Property<String>("id", of: classInfo, value: "")
  static let COUNT = Property<Int>("count", of: classInfo, value: 0)
  static let WEIGHTS = Property<[Double]>("weights", of: classInfo, value: [])
  static let EXTRA = Property<JSON>("extra", of: classInfo, value: .null)
  static let properties: [any PropertyInfo] = [ID_, COUNT, WEIGHTS, EXTRA]
  static let sections: [SectionAxiom<Tally>] = [
    SectionAxiom(properties: properties)
  ]
  static let tableColumns: [any PropertyInfo] = [COUNT]
  var instance_: Instance
  var id: String { self[Self.ID_] }
}

struct FilesAndListsTests {
  private let tally = Tally {
    $0[Tally.ID_] = "t"; $0[Tally.WEIGHTS] = [1.5, 2]
    $0[Tally.EXTRA] = ["b": "two", "a": 1]
  }

  @Test func aListOfNumbersAndAMapAreShownAndExported() {
    #expect(Tally.WEIGHTS.text(in: tally) != nil)
    #expect(Tally.WEIGHTS.cell(in: tally, [:]) == "1.5\n2")
    #expect(Tally.EXTRA.text(in: tally) == "a: 1, b: two")
    #expect(Tally.EXTRA.cell(in: tally, [:]) == #"{"a":1,"b":"two"}"#)
    #expect(Tally.EXTRA.text(in: Tally()) == nil)
  }

  @Test func aSearchWithNothingToSearchInKeepsTheRows() async {
    let x = Context(box: MemoryBox(["tallyDAO": [tally]]))
    let list = DAOList<Tally>(x.dao("tallyDAO"))
    list.query.text = "t"
    await list.load()
    #expect(list.rows.count == 1)
  }

  @Test func twoNewRowsWithOneTypedIdAreNotBothSaved() async throws {
    let box = MemoryBox()
    let x = Context(box: box, models: ["fenceDAO": Fence.self])
    let rows = RowImport<Fence>(
      try #require(RowFile(Data("id,name\nx,One\nx,Two\n".utf8))),
      into: "fenceDAO",
      allows: Set(Permission.allCases),
      names: ReferenceNames(x: x)
    )
    await rows.read()
    #expect(rows.waiting == 1)
    await rows.save()
    #expect(await box.row("fenceDAO", "x")?["name"] == "One")
    #expect(rows.saved == 1)
  }

  @Test func aNumberThatNobodyTouchedKeepsItsDigits() {
    let long = 46.35371234, shown = NumberText.text(for: long)
    let read = { (text: String) in Double(text) }
    #expect(NumberText.value(of: shown, over: long, read: read) == long)
    #expect(NumberText.value(of: "46.3", over: long, read: read) == 46.3)
    #expect(NumberText.value(of: "", over: long, read: read) == 0)
    #expect(NumberText.value(of: "-", over: long, read: read) == 0)
    #expect(NumberText.value(of: "46x", over: long, read: read) == nil)
    let tiny = 0.00000001
    #expect(
      NumberText.value(of: NumberText.text(for: tiny), over: tiny, read: read)
        == tiny
    )
    let whole = Int.max
    #expect(
      NumberText.value(of: NumberText.text(for: whole), over: whole) { _ in
        nil
      } == whole
    )
  }

  @Test(arguments: [
    ("de_DE", "weights", "1.234", true), ("de_DE", "weights", "2\n1.234", true),
    ("de_DE", "weights", "0.125", false), ("de_DE", "weights", "1.2340", false),
    ("en_CA", "weights", "1.234", false)
  ])
  func aNumberThatCanMeanAThousandHasAWarning(
    _ locale: String,
    _ column: String,
    _ cell: String,
    _ isWarned: Bool
  ) async throws {
    let x = Context(box: MemoryBox(), models: ["tallyDAO": Tally.self])
    let rows = RowImport<Tally>(
      try #require(RowFile(Data("\(column)\n\"\(cell)\"\n".utf8))),
      into: "tallyDAO",
      allows: Set(Permission.allCases),
      names: ReferenceNames(x: x),
      locale: Locale(identifier: locale)
    )
    await rows.read()
    #expect(rows.lines.map(\.outcome) == [.new])
    #expect((rows.lines.first?.warning != nil) == isWarned)
  }

  @Test func theAppsOwnNumbersComeBackWithNoWarning() async throws {
    let x = Context(box: MemoryBox(), models: ["tallyDAO": Tally.self])
    let row = Tally { $0[Tally.WEIGHTS] = [1.234, -12.5, 1000] }
    let cell = Tally.WEIGHTS.cell(in: row, [:])
    let rows = RowImport<Tally>(
      try #require(RowFile(Data("weights\n\"\(cell)\"\n".utf8))),
      into: "tallyDAO",
      allows: Set(Permission.allCases),
      names: ReferenceNames(x: x),
      locale: Locale(identifier: "de_DE")
    )
    await rows.read()
    let line = try #require(rows.lines.first)
    #expect(line.warning == nil)
    #expect(line.record.draft[Tally.WEIGHTS] == [1.234, -12.5, 1000])
  }

  @Test func aMenuShowsOnlyTheRowsOfItsPredicate() async throws {
    let north: JSON = [
      "class": "foam.mlang.predicate.Eq",
      "arg1": [
        "class": "__Property__", "forClass_": "com.example.farm.Fence",
        "name": "name"
      ],
      "arg2": ["class": "foam.mlang.Constant", "value": "North"]
    ]
    let menu = try #require(
      Menu(json: [
        "handler": ["config": ["daoKey": "fenceDAO", "predicate": north]]
      ])
    )
    let config = try #require(menu.config)
    let box = MemoryBox()
    await box.put("fenceDAO", ["id": "n", "name": "North"])
    await box.put("fenceDAO", ["id": "s", "name": "South"])
    let x = Context(box: box, models: ["fenceDAO": Fence.self])
    let view = DAOView<Fence>(
      daoKey: "fenceDAO",
      title: "North",
      allows: config.allows,
      x: x,
      predicate: config.rows
    )
    let list = view.list
    await list.load()
    #expect(list.rows.map(\.id) == ["n"])
    #expect(try await list.filteredDAO().count() == 1)
  }

  @Test func aNextPageThatFailsSaysSoAndCanBeTriedAgain() async {
    let server = Flaky()
    let list = DAOList<Fence>(
      ClientDAO(daoKey: "fenceDAO", box: server),
      pageSize: 1
    )
    await server.rows.put("fenceDAO", ["id": "n"])
    await server.rows.put("fenceDAO", ["id": "s"])
    await list.load()
    await server.cut(true)
    await list.loadMore()
    #expect(list.rows.count == 1 && list.nextPageProblem is URLError)
    await server.cut(false)
    await list.loadMore()
    #expect(list.rows.count == 2 && list.nextPageProblem == nil)
  }

  @Test func aRefreshReadsTheNamesAgain() async {
    let box = MemoryBox()
    await box.put("barnDAO", ["id": "n", "name": "Old"])
    let names = ReferenceNames(
      x: Context(box: box, models: ["barnDAO": Barn.self])
    )
    let target = ReferenceNames.Target(daoKey: "barnDAO", id: "n")
    await names.want(target)
    await box.put("barnDAO", ["id": "n", "name": "New"])
    await names.readAgain()
    #expect(names.names[target] == Barn { $0.name = "New" }.toSummary())
    await box.remove("barnDAO", "n")
    await names.readAgain()
    #expect(names.names[target] == nil && names.gone.contains(target))
  }

  @Test func aRefreshAsksOnlyForTheNamesOnScreen() async throws {
    let server = Flaky()
    for id in ["n", "s", "w"] {
      await server.rows.put("barnDAO", ["id": .string(id), "name": "Old"])
    }
    let names = ReferenceNames(
      x: Context(box: server, models: ["barnDAO": Barn.self])
    )
    let onScreen = ReferenceNames.Target(daoKey: "barnDAO", id: "n"),
      imported = ReferenceNames.Target(daoKey: "barnDAO", id: "s")
    await names.want(onScreen)
    // an import looks a row up by its name
    #expect(try await names.everything(in: "barnDAO").count == 3)

    for id in ["n", "s"] {
      await server.rows.put("barnDAO", ["id": .string(id), "name": "New"])
    }
    await server.cut(true)
    await names.readAgain()
    await server.cut(false)
    await names.readAgain()
    #expect(await server.lastIDs == ["n"])
    let new = Barn { $0.name = "New" }.toSummary()
    #expect(names.names[onScreen] == new)
    // the next import gets the new name as well
    #expect(try await names.all([imported])[imported] == new)
  }

  /// With no words a required field would look as if nothing was chosen.
  @Test func aNameThatCouldNotBeReadIsNotAnEmptyField() async {
    let server = Flaky()
    await server.rows.put("barnDAO", ["id": "n", "name": "North"])
    let names = ReferenceNames(
      x: Context(box: server, models: ["barnDAO": Barn.self])
    )
    let barn = ReferenceNames.Target(daoKey: "barnDAO", id: "n")
    await server.cut(true)
    await names.want(barn)
    #expect(names.unread == [barn] && names.gone.isEmpty)
    await server.cut(false)
    await names.want(barn)
    #expect(names.unread.isEmpty && names.names[barn] != nil)
  }

  @Test func theSectionsOfAScreenReadTheMenusOnce() async {
    let server = Flaky()
    let menus = SharedMenus(
      x: Context(box: server, models: ["fenceDAO": Fence.self])
    )
    async let one = menus.allows("fenceDAO")
    async let two = menus.allows("postDAO")
    _ = await (one, two)
    #expect(await server.reads == 1)
    menus.forget()
    await server.cut(true)
    #expect(await menus.allows("fenceDAO") == nil)
    await server.cut(false)
    #expect(await menus.allows("fenceDAO") == [], "a failed read is not kept")
    #expect(await server.reads == 3)
  }
}

/// A server whose connection can be cut.
private actor Flaky: Box {
  let rows = MemoryBox()
  private(set) var reads = 0
  /// The ids in the last query for some rows by their id.
  private(set) var lastIDs: [JSON]?
  private var isCut = false
  func cut(_ isCut: Bool) { self.isCut = isCut }

  func send(_ message: RPCMessage) async throws -> JSON {
    reads += 1
    if message.name == "select_" {
      lastIDs = [JSON](json: message.args[4]["arg2"]["value"])
    }
    if isCut { throw URLError(.notConnectedToInternet) }
    return try await rows.send(message)
  }
}
