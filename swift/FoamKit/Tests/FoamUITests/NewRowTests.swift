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

/// What the form of a new row starts with: the `factory` of each property.
struct NewRowTests {
  private let box = MemoryBox([
    "barnDAO": [Barn { ($0.id, $0.name) = ("north", "North") }],
    "billDAO": [Bill { $0.id = "old" }]
  ])
  private var x: Context { Context(box: box, models: Context.served) }

  @Test func aNewFormStartsWithWhatTheFactoriesGive() {
    let new = Record<Bill>(newIn: "billDAO", x: x)
    #expect(new.draft.payer == "Dana")
    #expect(
      new.draft.title == "Bill for Dana",
      "what a factory reads is filled before it"
    )
    #expect(new.draft.wood == .OTHER)
    let day = new.draft.day.map { $0.formatted(.day) }
    let today = Date.now.formatted(date: .abbreviated, time: .omitted)
    #expect(day == today, "a day is the day where the person is")
    #expect(!new.isDirty, "nobody has typed anything")
  }

  @Test func aFactoryThatFailsLeavesThePropertyEmpty() {
    let new = Record<Bill>(newIn: "billDAO", x: x)
    #expect(!Bill.BROKEN.isSet(in: new.draft))
  }

  @Test func aPersonCanChangeWhatAFactoryGave() async throws {
    let new = Record<Bill>(newIn: "billDAO", x: x)
    new.draft.title = ""
    #expect(!new.isValid && new.draft.title.isEmpty, "it runs only once")
    new.draft.title = "Hay"
    new.draft.payer = ""
    #expect(await new.save())
    let saved = try #require(await box.row("billDAO", new.data.id))
    #expect(saved["title"] == "Hay" && saved["payer"] == "")
    #expect(saved["wood"] == Wood.OTHER.json, "nobody touched it")
  }

  @Test func aValueThatIsThereStays() {
    let bills = Relationship<Barn>(
      "bills",
      label: "Bills",
      daoKey: "billDAO",
      targetProperty: Bill.BARN_ID
    )
    let ofNorth = Record<Bill>(
      newIn: "billDAO",
      x: x,
      relationship: bills.of(Barn { $0.id = "north" })
    )
    #expect(ofNorth.draft.barnId == "north", "the relationship set it first")
    var bill = Bill { $0.payer = "Sam" }
    bill.runFactories()
    #expect(bill.payer == "Sam" && bill.title == "Bill for Sam")
  }

  @Test func onlyTheFormOfANewRowRunsThem() async throws {
    let old = try #require(try await x.billDAO.find("old"))
    let record = Record(old, in: "billDAO", x: x, mode: .VIEW)
    await record.load()
    record.edit()
    #expect(record.draft.payer.isEmpty && record.draft.day == nil)
    #expect(Bill { $0.title = "Hay" }.payer.isEmpty, "code sets what it wants")
  }

  @Test func aNewRecordInsideARecordRunsThemToo() {
    let bill = Record<Bill>(newIn: "billDAO", x: x)
    let line = bill.nestedDraft(Bill.LINES)
    #expect(line.draft.what == "Hay")
    #expect(bill.draft.lines.isEmpty, "nothing is typed in it yet")
    line.draft.count = 2
    #expect(bill.draft.lines.map(\.what) == ["Hay"])
  }
}
