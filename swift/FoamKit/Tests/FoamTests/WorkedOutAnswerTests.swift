/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Testing
@testable import Foam

/// An enum whose function answers with whatever is typed in `said`.
private struct Door: FObject {
  static let classInfo = ClassInfo(
    id: "test.Door",
    label: "Door",
    instances: ["test.Door"]
  )
  static let SAID = Property<String>("said", of: classInfo, value: "")
  static let STATE = Property<Mood>(
    "state",
    of: classInfo,
    value: .CALM,
    expression: ModelFunction(
      "said",
      in: ModelFunctions(
        """
        function callModelFunction(name, row) {
          return JSON.stringify(JSON.parse(row).said || null);
        }
        """
      ),
      reads: [SAID]
    )
  )
  static let properties: [any PropertyInfo] = [SAID, STATE]
  var instance_: Instance
}

struct WorkedOutAnswerTests {
  private func door(_ said: String) -> Door { Door { $0[Door.SAID] = said } }

  @Test func theNameOfAnEnumValueIsThatValue() {
    #expect(Door.STATE.known(door("CROSS")) == .CROSS)
  }

  @Test func anAnswerThatCannotBeReadIsNotTheDefault() {
    #expect(Door.STATE.isUnknown(in: door("AJAR")))
  }

  @Test func noValueIsTheDefault() {
    #expect(Door.STATE.known(door("")) == .CALM)
  }
}
