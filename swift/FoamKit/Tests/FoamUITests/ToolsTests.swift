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

/// A place in a barn. It has a field of each type.
private struct Stall: FObject, Identifiable {
  static let classInfo = ClassInfo(
    id: "test.Stall",
    label: "Stall",
    instances: ["test.Stall"]
  )
  static let ID_: Property<String> = Property(
    "id",
    of: classInfo,
    value: "",
    label: "Id",
    visibility: Visibility(create: .HIDDEN, update: .RO)
  )
  static let NAME: Property<String> = Property(
    "name",
    of: classInfo,
    value: "",
    label: "Name",
    isRequired: true
  )
  static let KIND: Property<Kind> = Property(
    "kind",
    of: classInfo,
    value: .CONCEPT,
    label: "Kind"
  )
  static let IS_OPEN: Property<Bool> = Property(
    "isOpen",
    of: classInfo,
    value: false,
    label: "Open"
  )
  static let OWNER: Property<String> = Property(
    "owner",
    of: classInfo,
    value: "",
    label: "Owner",
    view: .reference(daoKey: "barnDAO")
  )
  static let SIZE: Property<Int> = Property(
    "size",
    of: classInfo,
    value: 0,
    label: "Size"
  )
  static let PRICE: Property<Double> = Property(
    "price",
    of: classInfo,
    value: 0,
    label: "Price"
  )
  static let BUILT: Property<Date?> = Property(
    "built",
    of: classInfo,
    value: nil,
    label: "Built",
    view: .day
  )
  static let CLEANED: Property<Date?> = Property(
    "cleaned",
    of: classInfo,
    value: nil,
    label: "Cleaned"
  )
  static let TOOLS: Property<[String]> = Property(
    "tools",
    of: classInfo,
    value: [],
    label: "Tools"
  )
  static let KEY: Property<String> = Property(
    "key",
    of: classInfo,
    value: "",
    label: "Key",
    view: .password
  )
  static let MADE_BY: Property<String> = Property(
    "madeBy",
    of: classInfo,
    value: "",
    label: "Made By",
    visibility: Visibility(.RO)
  )
  static let SECRET: Property<String> = Property(
    "secret",
    of: classInfo,
    value: "",
    label: "Secret",
    visibility: Visibility(.HIDDEN)
  )
  static let properties: [any PropertyInfo] = [
    ID_, NAME, KIND, IS_OPEN, OWNER, SIZE, PRICE, BUILT, CLEANED, TOOLS, KEY,
    MADE_BY, SECRET
  ]
  static let sections: [SectionAxiom<Stall>] = [
    SectionAxiom(properties: properties)
  ]
  static let tableColumns: [any PropertyInfo] = [
    NAME, SIZE, PRICE, IS_OPEN, KIND
  ]
  var instance_: Instance
  var id: String { self[Self.ID_] }
  func toSummary() -> String { self[Self.NAME] }
}

private func noon(_ day: String) -> Date {
  try! Date(day + "T12:00:00Z", strategy: .iso8601)
}

/// This time of that day where the test runs.
private func here(_ day: Int, _ hour: Int, _ minute: Int = 0) -> Date {
  Calendar.current.date(
    from: DateComponents(
      year: 2026,
      month: 12,
      day: day,
      hour: hour,
      minute: minute
    )
  )!
}

private let stalls = [
  Stall {
    $0[Stall.ID_] = "a"; $0[Stall.NAME] = "Fire door";
    $0[Stall.KIND] = .FEATURE; $0[Stall.IS_OPEN] = true;
    $0[Stall.OWNER] = "horses"; $0[Stall.SIZE] = 12
    $0[Stall.PRICE] = 9.5; $0[Stall.BUILT] = noon("2026-12-24");
    $0[Stall.CLEANED] = here(24, 23, 30);
    $0[Stall.TOOLS] = ["Rope", "Pitch fork"]; $0[Stall.MADE_BY] = "Zoe"
  },
  Stall {
    $0[Stall.ID_] = "b"; $0[Stall.NAME] = "Hay, \"dry\"\nand straw";
    $0[Stall.KIND] = .FEATURE; $0[Stall.OWNER] = "barn"; $0[Stall.SIZE] = 20
    $0[Stall.PRICE] = 10; $0[Stall.BUILT] = noon("2026-12-25");
    $0[Stall.CLEANED] = here(25, 0, 10); $0[Stall.TOOLS] = ["Broom, wide"]
  },
  Stall {
    $0[Stall.ID_] = "c"; $0[Stall.NAME] = "Empty"
  }
]

private let rows = MemoryBox([
  "stallDAO": stalls,
  "barnDAO": [
    ("horses", "Horses"), ("barn", "Barn"), ("two", "Twin"), ("twin", "Twin")
  ].map { row in Barn { ($0.id, $0.name) = row } }
])

/// The connection to a server, which can be cut.
actor Connection: Box {
  private let rows: MemoryBox
  private(set) var writes = 0
  private var isCut = false
  init(_ rows: MemoryBox) { self.rows = rows }
  func cut() { isCut = true }
  func mend() { isCut = false }
  /// The next change is made, and its answer does not come back.
  private var losesNext = false
  func loseNextAnswer() { losesNext = true }

  func send(_ message: RPCMessage) async throws -> JSON {
    if !message.isRead { writes += 1 }
    if isCut { throw URLError(.notConnectedToInternet) }
    let answer = try await rows.send(message)
    if !message.isRead, losesNext {
      losesNext = false
      throw URLError(.timedOut)
    }
    return answer
  }
}

/// "Free Stalls" is worked out, and its function fails.
private struct Yard: FObject, Identifiable {
  static let classInfo = ClassInfo(
    id: "test.Yard",
    label: "Yard",
    instances: ["test.Yard"]
  )
  static let ID_: Property<String> = Property("id", of: classInfo, value: "")
  static let FREE: Property<Int> = Property(
    "free",
    of: classInfo,
    value: 0,
    expression: ModelFunction(
      "free",
      in: ModelFunctions(
        "function callModelFunction() { throw new Error('No roof'); }"
      ),
      reads: []
    ),
    label: "Free Stalls"
  )
  static let properties: [any PropertyInfo] = [ID_, FREE]
  var instance_: Instance
  var id: String { self[Self.ID_] }
}

struct NotWorkedOutTests {
  @Test func theDefaultIsNotShownAsTheValue() {
    let yard = Yard(), known = Yard { $0[Yard.FREE] = 0 }
    #expect(
      Yard.FREE.text(in: yard) == nil && Yard.FREE.cell(in: yard, [:]) == ""
    )
    #expect(
      ReadRow.isShown(Yard.FREE, yard, x),
      "the page says that it could not be worked out"
    )
    #expect(
      Yard.FREE.text(in: known) == "0" && Yard.FREE.cell(in: known, [:]) == "0",
      "a real zero stays"
    )
  }

  private let x = Context(box: rows, models: [:])
}

struct FilterTests {
  private let x = Context(
    box: rows,
    models: ["barnDAO": Barn.self, "stallDAO": Stall.self]
  )
  private var list: DAOList<Stall> { DAOList(x.dao("stallDAO")) }

  private func found(_ property: any PropertyInfo, _ condition: Condition) async
    -> [String]
  {
    let list = list
    list.query.filters = [property.name: condition]
    await list.load()
    return list.rows.map(\.id).sorted()
  }

  @Test func eachTypeIsFilteredInItsOwnWay() async {
    #expect(await found(Stall.KIND, .oneOf([Kind.FEATURE.json])) == ["a", "b"])
    #expect(await found(Stall.IS_OPEN, .oneOf([true])) == ["a"])
    #expect(await found(Stall.OWNER, .oneOf(["horses", ""])) == ["a", "c"])
    #expect(await found(Stall.OWNER, .oneOf([""])) == ["c"])
    #expect(await found(Stall.NAME, .contains("DRY")) == ["b"])
    #expect(await found(Stall.TOOLS, .contains("fork")) == ["a"])
    #expect(await found(Stall.SIZE, .between(12, 20)) == ["a", "b"])
    #expect(await found(Stall.SIZE, .between(13, nil)) == ["b"])
    #expect(await found(Stall.SIZE, .between(nil, 0)) == ["c"])
    #expect(
      await found(Stall.PRICE, .between(.double(9.5), .double(9.5))) == ["a"]
    )
  }

  @Test func whatAPersonTypedIsSearchedAsTheyMeanIt() async {
    #expect(
      await found(Stall.NAME, .contains("dry ")) == ["b"],
      "the keyboard puts a space after a word"
    )
    #expect(Condition.contains(" ").isEmpty)
    #expect(await found(Stall.SIZE, .between(.double(12.5), nil)) == ["b"])
    #expect(await found(Stall.SIZE, .between(nil, .double(12.5))) == ["a", "c"])
  }

  @Test func rowsOfAnotherQueryDoNotStay() async {
    let server = Connection(rows),
      list = DAOList<Stall>(Context(box: server).dao("stallDAO"), pageSize: 1)
    await list.load()
    #expect(list.rows.count == 1 && list.hasMore)
    list.query.filters = ["kind": .oneOf([Kind.FEATURE.json])]
    await list.loadMore()
    #expect(
      list.rows.count == 1,
      "the next page would match the new query, and the rows on screen match the old one"
    )
    await server.cut()
    await list.load()
    #expect(list.rows.isEmpty && !list.hasMore && list.problem != nil)
  }

  @Test func rowsStayWhenTheSameQueryGetsNoAnswer() async {
    let server = Connection(rows),
      list = DAOList<Stall>(Context(box: server).dao("stallDAO"))
    await list.load()
    await server.cut()
    await list.load()
    #expect(list.rows.count == 3)
  }

  @Test func aRowThatIsNotThereIsKnownToBeGone() async {
    let names = ReferenceNames(x: x),
      gone = ReferenceNames.Target(daoKey: "barnDAO", id: "nobody"),
      barn = ReferenceNames.Target(daoKey: "barnDAO", id: "barn")
    async let one: Void = names.want(gone)
    async let two: Void = names.want(barn)
    _ = await (one, two)
    #expect(names.gone == [gone])
  }

  @Test func aDayIsAllOfItsHoursWhereThePersonIs() async {
    let day = noon("2026-12-24").json, next = noon("2026-12-25").json
    for property in [Stall.CLEANED, Stall.BUILT] {
      #expect(await found(property, .between(day, day)) == ["a"])
      #expect(await found(property, .between(next, nil)) == ["b"])
      #expect(
        await found(property, .between(nil, day)) == ["a"],
        "a row with no date is not before every day"
      )
    }
  }

  @Test func filtersWorkTogetherAndWithTheSearch() async {
    let list = list
    list.query.filters = [
      "kind": .oneOf([Kind.FEATURE.json]), "size": .between(nil, 15)
    ]
    await list.load()
    #expect(list.rows.map(\.id) == ["a"])
  }

  @Test func theValuesInUseAreCounted() async throws {
    let dao: any DAO<Stall> = x.dao("stallDAO")
    #expect(
      try await Stall.KIND.valuesInUse(in: dao) == [
        .init(value: Kind.FEATURE.json, count: 2),
        .init(value: Kind.CONCEPT.json, count: 1)
      ]
    )
    #expect(
      Set(try await Stall.OWNER.valuesInUse(in: dao)) == [
        .init(value: "horses", count: 1), .init(value: "barn", count: 1),
        .init(value: "", count: 1)
      ]
    )
    #expect(
      try await Stall.IS_OPEN.valuesInUse(in: dao) == [
        .init(value: false, count: 2), .init(value: true, count: 1)
      ]
    )
  }

  @Test func theValuesOfAFieldDoNotFollowItsOwnFilter() async throws {
    let list = list
    list.query.filters = [
      "owner": .oneOf(["horses"]), "kind": .oneOf([Kind.FEATURE.json])
    ]
    #expect(
      try await Stall.OWNER.valuesInUse(in: list.filteredDAO(without: "owner"))
        .count == 2
    )
  }

  @Test func aPersonFiltersOnlyByWhatTheyCanSee() {
    let fields = FilterSheet<Stall>.fields(x)
    #expect(
      fields.columns.map(\.name) == ["name", "size", "price", "isOpen", "kind"]
    )
    #expect(
      fields.others.map(\.name) == [
        "owner", "built", "cleaned", "tools", "madeBy"
      ],
      "no id, no password, and nothing that is always hidden"
    )
  }

  @Test func theColumnsArePickedByThePerson() {
    #expect(
      ChosenColumns.columns("", of: Stall.self, x) == nil,
      "the model's own"
    )
    #expect(
      ChosenColumns.columns("size,gone,name", of: Stall.self, x)?.map(\.name)
        == ["size", "name"],
      "in their order, without what the model lost"
    )
    #expect(
      !ChosenColumns.offered(Stall.self, x).contains {
        ["key", "secret"].contains($0.name)
      }
    )
  }
}

struct FileTests {
  private let shop = MemoryBox([
    "stallDAO": stalls,
    "barnDAO": [
      ("horses", "Horses"), ("barn", "Barn"), ("two", "Twin"), ("twin", "Twin")
    ].map { row in Barn { ($0.id, $0.name) = row } }
  ])
  private var x: Context {
    Context(box: shop, models: ["barnDAO": Barn.self, "stallDAO": Stall.self])
  }

  private func read(
    _ text: String,
    allows: Set<Permission> = Set(Permission.allCases)
  ) async throws -> RowImport<Stall> {
    let rows = RowImport<Stall>(
      try #require(RowFile(Data(text.utf8))),
      into: "stallDAO",
      allows: allows,
      names: ReferenceNames(x: x)
    )
    await rows.read()
    #expect(rows.problem == nil)
    return rows
  }

  private func export() async throws -> RowExport {
    try await RowExport(
      DAOList<Stall>(x.dao("stallDAO")),
      columns: Stall.properties.filter {
        !["id", "key", "secret"].contains($0.name)
      },
      title: "All/stalls",
      names: ReferenceNames(x: x)
    )
  }

  @Test func aFileThatWasExportedChangesNothing() async throws {
    let files = try await export()
    #expect(files.count == 3 && files.csv.lastPathComponent == "All-stalls.csv")
    for file in [files.csv, files.json] {
      let rows = try await read(String(contentsOf: file, encoding: .utf8))
      #expect(rows.lines.map(\.outcome) == [.same, .same, .same])
      #expect(rows.unused == [])
    }
  }

  @Test func eachValueOfAFileCanBeReadIntoANewRow() async throws {
    let text = try String(contentsOf: await export().csv, encoding: .utf8)
    // with no id each line is a new row
    let rows = try await read(text.replacing(#""Id""#, with: #""Old Id""#))
    #expect(rows.lines.map(\.outcome) == [.new, .new, .new])
    #expect(
      rows.unused == ["Old Id", "Made By"],
      "one is unknown, and one is only read"
    )
    for line in rows.lines {
      let stall = try #require(
        stalls.first { $0.toSummary() == line.record.draft.toSummary() }
      )
      for property in Stall.properties
      where !["id", "madeBy"].contains(property.name) {
        #expect(property.isSame(line.record.draft, stall), "\(property.name)")
      }
    }
  }

  @Test func aFileHasAllRowsAndNotOnlyThoseOnScreen() async throws {
    let many = MemoryBox([
      "stallDAO": (1...120).map { n in
        Stall {
          $0[Stall.ID_] = "s\(n)"; $0[Stall.NAME] = "Stall \(n)"
        }
      }
    ])
    let x = Context(box: many, models: ["stallDAO": Stall.self])
    let files = try await RowExport(
      DAOList<Stall>(x.dao("stallDAO")),
      columns: [Stall.NAME],
      title: "Stalls",
      names: ReferenceNames(x: x)
    )
    #expect(files.count == 120)
    #expect(
      try String(contentsOf: files.csv, encoding: .utf8).split(separator: "\n")
        .count == 121
    )
    ExportedFiles.clear()
    #expect(!FileManager.default.fileExists(atPath: files.csv.path))
  }

  @Test func aSpreadsheetIsWrittenAsFoamWritesIt() async throws {
    let file = try await export().csv,
      text = try String(contentsOf: file, encoding: .utf8),
      lines = text.split(separator: "\n", omittingEmptySubsequences: false)
    #expect(
      try Data(contentsOf: file).prefix(3) == Data([0xEF, 0xBB, 0xBF]),
      "the mark for Excel"
    )
    #expect(
      lines[0].hasSuffix(
        #""Name","Kind","Open","Owner","Size","Price","Built","Cleaned (\#(TimeZone.current.identifier))","Tools","Made By","Id""#
      )
    )
    #expect(
      lines.contains(
        #""Fire door","Feature","true","Horses","12","9.5","2026-12-24","2026-12-24 23:30:00","Rope"#
      )
    )
    #expect(lines.contains(#""Empty","Concept","false",,"0","0",,,,,"c""#))
    #expect(text.contains(#""Hay, ""dry"""#))
  }

  @Test func aSpreadsheetFromAnotherCountryIsRead() throws {
    #expect(
      CSV.rows("Name;Size\r\n\"a;b\";1\r\n") == [["Name", "Size"], ["a;b", "1"]]
    )
    #expect(CSV.rows("Name\tSize\nx,y\t2") == [["Name", "Size"], ["x,y", "2"]])
    #expect(CSV.rows("a,b\r\"c\r\nd\",\"\"") == [["a", "b"], ["c\r\nd", ""]])
    #expect(
      CSV.rows("5\" pipe,x") == [["5\" pipe", "x"]],
      "a quote inside a cell is a quote"
    )
    #expect(
      RowFile(Data("Name\nCaf\u{e9}".data(using: .windowsCP1252)!))?.rows.first?
        .cells["Name"] == .text("Café")
    )
    #expect(RowFile(Data("Name,Size\n,\n".utf8)) == nil, "no rows")
  }

  @Test func aNarrowRowShowsNoBareYesAndNoBareNumber() {
    #expect(
      RowSummary(object: stalls[0], daoKey: "").others.map(\.name) == ["kind"]
    )
  }

  @Test func aNumberIsReadAsItsCountryWritesItOrNotAtAll() {
    let canada = Locale(identifier: "en_CA"),
      germany = Locale(identifier: "de_DE")
    #expect(
      ["9.5", "-3", "1,234.5", "9,5", "1,23,4", "", "nan", "1e3"].map {
        CellNumber.read($0, canada)
      } == [9.5, -3, 1234.5, nil, nil, nil, nil, nil]
    )
    #expect(
      ["9.5", "9,5", "1.234,50", "1.234.567"].map {
        CellNumber.read($0, germany)
      } == [9.5, 9.5, 1234.5, 1_234_567]
    )
  }

  @Test func aDateIsReadAsThisCountryWritesItOrNotAtAll() {
    let canada = Locale(identifier: "en_CA"),
      states = Locale(identifier: "en_US"),
      britain = Locale(identifier: "en_GB")
    let read = { (text: String, locale: Locale) in
      CellDate.read(text, isDay: false, locale)?.date
    }
    #expect(read("2026-12-24 23:30", canada) == here(24, 23, 30))
    #expect(
      ["12/24/2026 23:30", "12/24/2026 11:30 PM", "12/24/2026 23:30:00"].map {
        read($0, states)
      } == Array(repeating: here(24, 23, 30), count: 3)
    )
    #expect(read("24/12/2026 23:30", britain) == here(24, 23, 30))
    #expect(
      ["24-12-26", "24/12/2026", "12/24/26", "2026-12-24x", "2026-13-01"].map {
        read($0, states)
      } == [nil, nil, nil, nil, nil]
    )
    #expect(
      CellDate.read("12/24/2026", isDay: true, states)?.date
        == noon("2026-12-24")
    )
    #expect(CellDate.read("24-12-26", isDay: true, states) == nil)
  }

  @Test func aSpreadsheetThatLeavesTheSecondsOutChangesNoTime() async throws {
    let exact = here(24, 23, 30).addingTimeInterval(45.25)
    _ = try await x.dao("stallDAO", of: Stall.self).put(
      Stall {
        $0 = stalls[0]; $0[Stall.CLEANED] = exact
      }
    )
    for (cell, changed) in [
      "2026-12-24 23:30": ["name"], "2026-12-24": ["name"],
      "2026-12-24 23:31": ["name", "cleaned"]
    ] {
      let rows = try await read("id,name,cleaned\na,Fire gate,\(cell)\n")
      #expect(rows.lines[0].record.changed.map(\.name) == changed, "\(cell)")
    }
  }

  /// The first person is in Halifax, and this device is somewhere else.
  @Test func aFileKeepsItsTimesInAnotherTimeZone() async throws {
    let halifax = try #require(TimeZone(identifier: "America/Halifax")),
      tokyo = try #require(TimeZone(identifier: "Asia/Tokyo")),
      there = stalls[0]
    for zone in [halifax, tokyo] {
      let title = Stall.column(Stall.CLEANED, zone),
        cell = Stall.CLEANED.cell(in: there, [:], zone)
      #expect(title == "Cleaned (\(zone.identifier))")
      let same = try await read("id,name,\(title)\na,Fire gate,\(cell)\n")
      #expect(
        same.lines[0].record.changed.map(\.name) == ["name"],
        "the same moment, in \(zone.identifier)"
      )
      #expect(same.unused.isEmpty)
    }
    let new = try await read(
      "name,Cleaned (Asia/Tokyo)\nOne,2026-12-25 09:00\n"
    )
    #expect(
      new.lines[0].record.draft[Stall.CLEANED]
        == (try Date("2026-12-25T00:00:00Z", strategy: .iso8601))
    )
    // the same text in another zone is another time
    let moved = try await read(
      "id,Cleaned (\(zoneFarFromHere))\na,2026-12-24 23:30:00\n"
    )
    #expect(moved.lines[0].record.changed.map(\.name) == ["cleaned"])
  }
  private var zoneFarFromHere: String {
    TimeZone.current.secondsFromGMT() > 0 ? "America/Halifax" : "Asia/Tokyo"
  }

  @Test func onlyATimeHasAZoneInItsColumn() {
    #expect(
      Stall.column(Stall.BUILT) == "Built" && Stall.column(Stall.NAME) == "Name"
    )
    #expect(
      Stall.property(under: "cleaned (UTC)")?.name == "cleaned"
        && Stall.property(under: "Cleaned")?.name == "cleaned"
    )
    #expect(
      ["Name (UTC)", "Built (UTC)", "Cleaned (Souris)", "Cleaned ()"].allSatisfy
      {
        Stall.property(under: $0) == nil
      }
    )
  }

  @Test func twoRowsWithOneIdAreNotBothSaved() async throws {
    let rows = try await read("id,name\na,Fire gate\na,Copy\nb,Hay\n")
    #expect(
      rows.lines[0].outcome == .changed && rows.lines[2].outcome == .changed
        && rows.waiting == 2
    )
    if case .wrong = rows.lines[1].outcome {
    } else {
      Issue.record("the copy would overwrite the first one")
    }
  }

  @Test func aSecondTryDoesNotOverwriteWhatSomebodyElseWrote() async throws {
    let rows = try await read("id,name\na,From the file\n")
    _ = try await x.dao("stallDAO", of: Stall.self).put(
      Stall {
        $0 = stalls[0]; $0[Stall.NAME] = "Typed by Mia"
      }
    )
    await rows.save()
    #expect(rows.waiting == 0)
    await rows.save()
    #expect(await shop.row("stallDAO", "a")?["name"] == "Typed by Mia")
  }

  @Test func withNoConnectionTheImportStopsAndCanGoOn() async throws {
    let server = Connection(shop),
      x = Context(box: server, models: ["stallDAO": Stall.self])
    let rows = RowImport<Stall>(
      try #require(RowFile(Data("name\nOne\nTwo\nThree\n".utf8))),
      into: "stallDAO",
      allows: Set(Permission.allCases),
      names: ReferenceNames(x: x)
    )
    await rows.read()
    await server.cut()
    await rows.save()
    #expect(await server.writes == 1)
    #expect(rows.saved == 0 && rows.waiting == 3)
    await server.mend()
    await rows.save()
    #expect(rows.saved == 3 && rows.waiting == 0)
  }

  @Test func aLostAnswerMakesNoSecondRow() async throws {
    let server = Connection(shop),
      x = Context(box: server, models: ["stallDAO": Stall.self])
    let rows = RowImport<Stall>(
      try #require(RowFile(Data("name\nOne\nTwo\n".utf8))),
      into: "stallDAO",
      allows: Set(Permission.allCases),
      names: ReferenceNames(x: x)
    )
    await rows.read()
    await server.loseNextAnswer()
    await rows.save()
    #expect(await shop.count("stallDAO") == 4)
    #expect(rows.saved == 0 && rows.waiting == 2)
    await rows.save()
    #expect(await shop.count("stallDAO") == 5)
    #expect(rows.saved == 2 && rows.waiting == 0)
  }

  @Test func aRowThatTheServerNumbersIsNotSentTwice() async throws {
    let server = Connection(MemoryBox(["horseDAO": []])),
      x = Context(box: server, models: ["horseDAO": Horse.self])
    let rows = RowImport<Horse>(
      try #require(RowFile(Data("name\nStall\nHalter\n".utf8))),
      into: "horseDAO",
      allows: Set(Permission.allCases),
      names: ReferenceNames(x: x)
    )
    await rows.read()
    await server.loseNextAnswer()
    await rows.save()
    #expect(
      rows.waiting == 1,
      "the first may be there, so a person has to look"
    )
    if case .wrong = rows.lines[0].outcome {
    } else {
      Issue.record("the line shows no problem")
    }
    await rows.save()
    #expect(await server.writes == 2 && rows.saved == 1)
  }

  @Test func anIdThatIsNotThereIsNoReference() async throws {
    let rows = try await read(
      #"[{"name": "One", "owner": "Horses"}, {"name": "Two", "owner": "horses"}]"#
    )
    if case .wrong(let message) = rows.lines[0].outcome {
      #expect(message.contains("Horses"))
    } else {
      Issue.record("Horses is a name, and no id")
    }
    #expect(rows.lines[1].outcome == .new)
  }

  @Test func eachRowShowsWhatItWouldDo() async throws {
    let rows = try await read(
      """
      id,name,size,owner,built,kind,open
      a,Fire door,13,Horses,2026-12-24,Feature,yes
      c,Empty,,,,,
      ,New one,3,barn,,feature,no
      zz,Stranger,1,,,,
      ,,5,,,,
      ,Bad day,1,,tomorrow,,
      ,Bad kind,1,,,Horse,
      ,Bad owner,1,Nobody,,,
      ,Two owners,1,Twin,,,
      """
    )
    #expect(
      rows.lines.map(\.id) == Array(2...10),
      "as a spreadsheet numbers them"
    )
    #expect(
      rows.lines[0].outcome == .changed
        && rows.lines[0].record.changed.map(\.name) == ["size"]
    )
    #expect(rows.lines[1].outcome == .same)
    #expect(
      rows.lines[2].outcome == .new
        && rows.lines[2].record.draft[Stall.OWNER] == "barn"
        && rows.lines[2].record.draft[Stall.KIND] == .FEATURE
    )
    #expect(
      rows.lines[3].outcome == .new && rows.lines[3].record.draft.id == ""
        && rows.unknownIDs == 1
    )
    let wrong = rows.lines[4...].map {
      if case .wrong(let message) = $0.outcome { message } else { "" }
    }
    #expect(wrong.count == 5)
    for (message, field) in zip(
      wrong,
      ["Name", "Built", "Kind", "Owner", "Owner"]
    ) { #expect(message.hasPrefix(field + ":"), "\(message)") }
    #expect(rows.waiting == 3 && rows.unused == [])
  }

  @Test func onlyGoodRowsAreSavedAndEachOnlyInItsCells() async throws {
    let rows = try await read("id,size,made by\na,13,Mia\n,1,\n")
    #expect(rows.unused == ["made by"])
    // somebody else changes the row while the person looks at the file
    _ = try await x.dao("stallDAO", of: Stall.self).put(
      Stall {
        $0 = stalls[0]; $0[Stall.NAME] = "Fire gate"
      }
    )
    await rows.save()
    #expect(rows.saved == 1 && rows.waiting == 0)
    let saved = try #require(await shop.row("stallDAO", "a"))
    #expect(
      saved["size"] == 13 && saved["name"] == "Fire gate"
        && saved["madeBy"] == "Zoe"
    )
    #expect(rows.lines[1].outcome != .saved)
  }

  @Test func aPersonWhoMayOnlyMakeRowsChangesNone() async throws {
    let rows = try await read(
      "id,name\na,Other\n,New",
      allows: [.create, .import]
    )
    #expect(rows.waiting == 1)
    if case .wrong = rows.lines[0].outcome {
    } else {
      Issue.record("the line shows no problem")
    }
  }

  @Test func aFileOfAnotherProgramIsRead() async throws {
    let rows = try await read(
      #"[{"name": "Hand made", "kind": "FEATURE", "built": "2026-12-24", "size": 4, "color": "red"}]"#
    )
    #expect(rows.lines.map(\.outcome) == [.new] && rows.unused == ["color"])
    let draft = try #require(rows.lines.first).record.draft
    #expect(
      draft[Stall.KIND] == .FEATURE && draft[Stall.BUILT] == noon("2026-12-24")
        && draft[Stall.SIZE] == 4
    )
  }
}

private extension Context {
  func dao<Of: FObject>(_ daoKey: String, of _: Of.Type) -> any DAO<Of> {
    dao(daoKey)
  }
}
