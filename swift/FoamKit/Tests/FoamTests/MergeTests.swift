/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import FarmModel
import Foundation
import Testing
@testable import Foam

/// The three-way rule, for one property after the other.
struct MergeTests {
  private func barn(_ name: String, _ text: String = "") -> Barn {
    Barn { ($0.id, $0.name, $0.description) = ("b", name, text) }
  }

  @Test(arguments: [
    // before, mine, theirs; what the row has then, and what goes out
    ("a", "a", "b", "b", false), ("a", "b", "a", "b", true),
    ("a", "b", "b", "b", false), ("a", "a", "a", "a", false)
  ])
  func oneSideChanged(
    _ before: String,
    _ mine: String,
    _ theirs: String,
    _ now: String,
    _ goesOut: Bool
  ) {
    let merge = Merge(
      before: barn(before),
      mine: barn(mine),
      sent: nil,
      theirs: barn(theirs)
    )
    #expect(merge.row.name == now)
    #expect(merge.isChange == goesOut)
    #expect(merge.conflicts.isEmpty)
  }

  @Test func bothSidesChangedTheSameProperty() {
    let merge = Merge(
      before: barn("a", "x"),
      mine: barn("b", "y"),
      sent: nil,
      theirs: barn("c", "x")
    )
    #expect(merge.conflicts == ["name"])
  }

  @Test func whatThisPhoneSentCountsAsItsOwn() {
    let merge = { (mine: String, theirs: String) in
      Merge(
        before: self.barn("a"),
        mine: self.barn(mine),
        sent: self.barn("b"),
        theirs: self.barn(theirs)
      )
    }
    #expect(merge("c", "b").row.name == "c", "it arrived")
    #expect(merge("c", "a").row.name == "c", "it did not arrive")
    #expect(merge("a", "b").row.name == "a", "and it was changed back")
    #expect(merge("c", "d").conflicts == ["name"])
    #expect(merge("a", "d").row.name == "d")
  }

  @Test func theValuesAreComparedAndNotTheirTexts() throws {
    let phone = try #require(
      Bill(json: [
        "id": "1", "paid": false,
        "lines": [["what": "Hay", "count": 0], ["what": "", "count": 2]]
      ])
    )
    let server = try #require(
      Bill(json: [
        "id": "1",
        "lines": [
          ["class": "com.example.farm.BillLine", "what": "Hay"],
          ["count": .double(2)]
        ]
      ])
    )
    var mine = phone
    mine[Bill.LINES][0].what = "Straw"
    let merge = Merge(before: phone, mine: mine, sent: nil, theirs: server)
    #expect(merge.conflicts.isEmpty)
    #expect(merge.row.lines.map(\.what) == ["Straw", ""])
    #expect(
      Merge(before: phone, mine: phone, sent: nil, theirs: server)
        .isChange == false
    )
    #expect(
      JSON.areSame(["a": [1, .null]], ["a": [.double(1), .null], "b": .null])
    )
    #expect(!JSON.areSame([1], [1, 2]) && !JSON.areSame(1, "1"))
  }

  @Test func aValueUnderItsShortNameIsTheSameProperty() throws {
    let row = { (json: JSON) in VisitSignJunction(json: json)! }
    let merge = Merge(
      before: row(["s": "v", "t": "a"]),
      mine: row(["sourceId": "v", "targetId": "b"]),
      sent: nil,
      theirs: row(["s": "v", "t": "a"])
    )
    #expect(merge.conflicts.isEmpty)
    #expect(merge.row.json["targetId"] == "b" && merge.row.json["t"].isNull)
  }

  /// The server would keep the value of today for ever.
  @Test func aValueThatIsWorkedOutIsNotSent() {
    let before = Sum { $0[Sum.A] = 1 }
    var mine = before
    mine[Sum.A] = 2
    #expect(mine[Sum.TWICE] != before[Sum.TWICE])
    let merge = Merge(before: before, mine: mine, sent: nil, theirs: before)
    #expect(merge.row.json == ["class": "test.Sum", "a": 2])
  }

  @Test func aValueThatThisAppCannotReadIsNoReasonToOverwriteIt() throws {
    let row = { (mood: JSON) in Note(json: ["id": "n", "mood": mood])! }
    let same = Merge(
      before: row("7"),
      mine: row("7"),
      sent: nil,
      theirs: row("8")
    )
    #expect(same.row.json["mood"] == "8" && !same.isChange)
    let both = Merge(
      before: row("7"),
      mine: row("1"),
      sent: nil,
      theirs: row("8")
    )
    #expect(both.conflicts == ["mood"])
  }
}

private struct Sum: FObject {
  static let classInfo = ClassInfo(
    id: "test.Sum",
    label: "Sum",
    instances: ["test.Sum"]
  )
  static let A = Property("a", of: classInfo, value: 0)
  static let TWICE = Property(
    "twice",
    of: classInfo,
    value: 0,
    expression: ModelFunction(
      "twice",
      in: ModelFunctions(
        """
        function callModelFunction(name, row) {
          return JSON.stringify(2 * JSON.parse(row).a);
        }
        """
      ),
      reads: [A]
    )
  )
  static let properties: [any PropertyInfo] = [A, TWICE]
  var instance_: Instance
  init(instance_: Instance) { self.instance_ = instance_ }
}
