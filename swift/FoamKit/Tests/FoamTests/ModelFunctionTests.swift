/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import Testing
@testable import Foam

/// A model with functions, as the generator writes one. The script is small,
/// but it answers as callModelFunction.js does.
private struct Plan: FObject, Identifiable {
  static let classInfo = ClassInfo(
    id: "test.Plan",
    label: "Plan",
    instances: ["test.Plan"]
  )
  static let ID_: Property<String> = Property("id", of: classInfo, value: "")
  static let MOOD: Property<Mood> = Property(
    "mood",
    of: classInfo,
    value: .CALM
  )
  static let START: Property<Date?> = Property(
    "start",
    of: classInfo,
    value: nil
  )
  static let END: Property<Date?> = Property(
    "end",
    of: classInfo,
    value: nil,
    visibility: Visibility(
      create: .HIDDEN,
      update: .RO,
      functions: [
        .VIEW: ModelFunction("shows", in: .test, reads: [MOOD]),
        .EDIT: ModelFunction("shows", in: .test, reads: [MOOD])
      ]
    ),
    isRequired: true,
    checks: [ModelFunction("backwards", in: .test, reads: [START, END])]
  )
  static let ODD: Property<String> = Property(
    "odd",
    of: classInfo,
    value: "",
    visibility: Visibility(ModelFunction("breaks", in: .test, reads: [ODD])),
    checks: [ModelFunction("breaks", in: .test, reads: [ODD])]
  )
  static let SECONDS: Property<Int> = Property(
    "seconds",
    of: classInfo,
    value: 0,
    expression: ModelFunction("seconds", in: .test, reads: [START, END])
  )
  static let USUAL: Property<Mood> = Property(
    "usual",
    of: classInfo,
    value: .CALM,
    expression: ModelFunction("usual", in: .test, reads: [SECONDS])
  )
  static let MIDDLE: Property<Date?> = Property(
    "middle",
    of: classInfo,
    value: nil,
    expression: ModelFunction("middle", in: .test, reads: [START, END])
  )
  static let LOST: Property<String> = Property(
    "lost",
    shortName: "l",
    of: classInfo,
    value: "?",
    expression: ModelFunction("lost", in: .test, reads: [ODD])
  )
  static let properties: [any PropertyInfo] = [
    ID_, MOOD, START, END, ODD, SECONDS, USUAL, MIDDLE, LOST
  ]
  static let sections: [SectionAxiom<Plan>] = [
    SectionAxiom(properties: properties)
  ]
  var instance_: Instance
  var id: String { self[Self.ID_] }
}

extension ModelFunctions {
  fileprivate static let test = ModelFunctions(
    """
    function revive(key, v) { return v && v.class === '__Timestamp__' ? new Date(v.value) : v; }
    const functions = {
      shows: row => row.mood.ordinal === 1 ? { name: 'RW' } : { name: 'HIDDEN' },
      backwards: row => row.end && row.start && row.end < row.start ? 'It ends before it starts' : false,
      breaks: row => { throw new Error('no'); },
      lost: row => { if (row.odd) throw new Error('no'); return 'found'; },
      echo: row => row.lost,
      seconds: row => row.end ? (row.end - row.start) / 1000 : 0,
      usual: row => ({ class: 'test.Mood', ordinal: row.seconds > 5 ? 1 : 0, name: '' }),
      middle: row => row.end && { class: '__Timestamp__', value: (+row.start + +row.end) / 2 }
    };
    function callModelFunction(name, text) { return JSON.stringify(functions[name](JSON.parse(text, revive))) || 'null'; }
    """
  )
}

struct ModelFunctionTests {
  private func plan(
    _ mood: Mood = .CROSS,
    start: Double = 9,
    end: Double? = nil
  ) -> Plan {
    Plan {
      $0[Plan.MOOD] = mood; $0[Plan.START] = Date(timeIntervalSince1970: start);
      $0[Plan.END] = end.map(Date.init(timeIntervalSince1970:))
    }
  }

  @Test func theRowDecidesWhetherAFieldShows() {
    #expect(Plan.END.visibility(.EDIT, plan(.CROSS)) == .RW)
    #expect(Plan.END.visibility(.EDIT, plan(.CALM)) == .HIDDEN)
    #expect(
      Plan.END.visibility(.VIEW, plan(.CROSS)) == .RO,
      "nothing is typed in a record that is only read"
    )
    #expect(
      Plan.END.visibility(.CREATE, plan(.CROSS)) == .HIDDEN,
      "this mode has no function"
    )
  }

  @Test func aFunctionMayNameAMode() {
    #expect(
      DisplayMode(json: "HIDDEN") == .HIDDEN
        && DisplayMode(json: ["name": "RO"]) == .RO
    )
    #expect(
      DisplayMode(json: nil) == nil && DisplayMode(json: .null) == nil
        && DisplayMode(json: "x") == nil
    )
  }

  @Test func theModelsMessageComesBeforeTheUsualChecks() {
    #expect(
      Plan.END.problem(in: plan(end: 2)) == .message("It ends before it starts")
    )
    #expect(Plan.END.problem(in: plan()) == .required)
    #expect(Plan.END.problem(in: plan(end: 12)) == nil)
  }

  @Test func aFunctionThatFailsGivesTheSaferAnswer() {
    #expect(Plan.ODD.visibility(.CREATE, plan()) == .HIDDEN)
    #expect(Plan.ODD.visibility(.EDIT, plan()) == .RO)
    #expect(Plan.ODD.problem(in: plan()) == nil)
    #expect(
      !ModelFunction("breaks", in: .test, reads: [Plan.ODD]).isTrue(for: plan())
    )
    #expect(
      Plan.END.visibility(.EDIT, plan(.CROSS)) == .RW,
      "the next call is answered again"
    )
  }

  @Test func aValueGoesToAFunctionWithItsType() {
    let row = plan(end: 2)
    #expect(row.inModelFunction["mood"] == ["class": "test.Mood", "ordinal": 1])
    #expect(row.inModelFunction["odd"] == "", "one that is not set too")
    #expect(
      row.inModelFunction["end"] == ["class": "__Timestamp__", "value": 2000]
    )
  }

  @Test func aPropertyIsWorkedOutFromOthers() {
    #expect(plan(start: 2, end: 9)[Plan.SECONDS] == 7)
    #expect(
      plan(start: 2, end: 9)[Plan.USUAL] == .CROSS,
      "from one that is worked out itself"
    )
    #expect(
      plan(start: 2, end: 9)[Plan.MIDDLE] == Date(timeIntervalSince1970: 5.5)
    )
    #expect(plan()[Plan.MIDDLE] == nil)
    #expect(plan()[Plan.LOST] == "found")
    #expect(
      ModelFunction("usual", in: .test, reads: [Plan.USUAL]).reads(any: ["end"]
      ),
      "a change of the end changes it too"
    )
  }

  @Test func aValueThatCannotBeWorkedOutIsNotTakenForTheDefault() {
    let row = Plan { $0[Plan.ODD] = "x" }
    #expect(
      Plan.LOST.isUnknown(in: row) && Plan.LOST.known(row) == nil
        && row[Plan.LOST] == "?"
    )
    #expect(
      row.inModelFunction["lost"].isNull && row.inModelFunction["odd"] == "x",
      "a function that gets the whole row does not see the default"
    )
    #expect(Plan.LOST.problem(in: row) == nil, "the server checks it")
    let readsIt = ModelFunction("echo", in: .test, reads: [Plan.LOST])
    #expect(readsIt(row) == nil, "a function that reads it fails too")
    #expect(!Plan.LOST.isUnknown(in: plan()) && readsIt(plan()) == "found")
    #expect(!Plan.MIDDLE.isUnknown(in: plan()), "null is an answer")
    #expect(
      !Plan.LOST.isUnknown(
        in: Plan {
          $0[Plan.ODD] = "x"; $0[Plan.LOST] = "typed"
        }
      ),
      "a value of its own needs no function"
    )
  }

  @Test func aValueOfItsOwnWinsAndOnlyThatTravels() throws {
    var row = plan(start: 2, end: 9)
    #expect(row.json["seconds"].isNull)
    #expect(!Plan.SECONDS.isSet(in: row))
    row[Plan.SECONDS] = 1
    #expect(
      row[Plan.SECONDS] == 1 && row[Plan.USUAL] == .CALM
        && row.json["seconds"] == 1
    )
    let short = try #require(Plan(json: ["l": "here"]))
    #expect(
      short[Plan.LOST] == "here" && Plan.LOST.isSet(in: short),
      "also under its short name"
    )
  }

  @Test func whatIsFalseInJavaScript() {
    for (value, isTrue) in [
      ("0", false), ("''", false), ("null", false), ("undefined", false),
      ("[]", true), ("'x'", true), ("2", true), ("{}", true)
    ] {
      #expect(
        ModelFunction(
          "x",
          in: ModelFunctions(
            "function callModelFunction() { return JSON.stringify(\(value == "{}" ? "({})" : value)) || 'null'; }"
          ),
          reads: []
        ).isTrue(for: plan()) == isTrue,
        "\(value)"
      )
    }
  }

  @Test func aFunctionThatFailsRequiresAConfirmation() {
    let confirmation = {
      Confirmation.when(
        ModelFunction(
          $0,
          in: .test,
          reads: [Plan.MOOD, Plan.ODD, Plan.START, Plan.END]
        )
      )
    }
    #expect(
      confirmation("backwards").isRequired(for: plan(end: 2))
        && !confirmation("backwards").isRequired(for: plan(end: 12))
    )
    #expect(
      confirmation("breaks").isRequired(for: plan()),
      "one confirmation too many does no harm"
    )
    #expect(
      Confirmation.always.isRequired(for: plan())
        && !Confirmation.never.isRequired(for: plan())
    )
  }

  @Test func aNameIsTheModelsSummaryAndElseTheId() {
    let row = Plan {
      $0[Plan.ID_] = "p7"; $0[Plan.START] = Date(timeIntervalSince1970: 9);
      $0[Plan.END] = Date(timeIntervalSince1970: 2)
    }
    #expect(
      row.summary(
        from: ModelFunction(
          "backwards",
          in: .test,
          reads: [Plan.START, Plan.END]
        )
      ) == "It ends before it starts"
    )
    #expect(
      row.summary(from: ModelFunction("breaks", in: .test, reads: [Plan.ODD]))
        == "p7"
    )
    #expect(
      row.summary(from: ModelFunction("middle", in: .test, reads: [])) == "p7",
      "no name is no name"
    )
  }

  @Test func manyScreensMayCallAtOnce() async {
    let row = plan(.CROSS)
    await withTaskGroup(of: Bool.self) { group in
      for _ in 0..<200 {
        group.addTask { Plan.END.visibility(.EDIT, row) == .RW }
      }
      for await isRight in group { #expect(isRight) }
    }
  }
}
