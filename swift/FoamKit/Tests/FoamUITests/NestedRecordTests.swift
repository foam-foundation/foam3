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

/// Where a barn is. It has no id and no name of its own, and its town is
/// required.
private struct Address: FObject {
  static let classInfo = ClassInfo(
    id: "test.Address",
    label: "Address",
    instances: ["test.Address"]
  )
  static let STREET: Property<String> = Property(
    "street",
    of: classInfo,
    value: "",
    label: "Street"
  )
  static let TOWN: Property<String> = Property(
    "town",
    of: classInfo,
    value: "",
    label: "Town",
    isRequired: true
  )
  static let SECRET: Property<String> = Property(
    "secret",
    of: classInfo,
    value: "",
    visibility: Visibility(.HIDDEN),
    isRequired: true
  )
  static let properties: [any PropertyInfo] = [STREET, TOWN, SECRET]
  static let sections: [SectionAxiom<Address>] = [
    SectionAxiom(properties: properties)
  ]
  static let tableColumns: [any PropertyInfo] = [STREET, TOWN]
  var instance_: Instance
}

private struct Barn: FObject, Identifiable {
  static let classInfo = ClassInfo(
    id: "test.Barn",
    label: "Barn",
    instances: ["test.Barn"]
  )
  static let ID_: Property<String> = Property("id", of: classInfo, value: "")
  static let NAME: Property<String> = Property("name", of: classInfo, value: "")
  static let ADDRESS: Property<Address?> = Property(
    "address",
    of: classInfo,
    value: nil,
    label: "Address",
    autoValidate: true
  )
  static let GATES: Property<[Address]> = Property(
    "gates",
    of: classInfo,
    value: [],
    label: "Gates"
  )
  static let properties: [any PropertyInfo] = [ID_, NAME, ADDRESS, GATES]
  static let sections: [SectionAxiom<Barn>] = [
    SectionAxiom(properties: [NAME, ADDRESS, GATES])
  ]
  var instance_: Instance
  var id: String { self[Self.ID_] }
}

struct NestedRecordTests {
  private let memory = MemoryBox([
    "barnDAO": [
      Barn {
        $0[Barn.ID_] = "b"; $0[Barn.NAME] = "North"
      }
    ]
  ])
  private var x: Context { Context(box: memory) }
  private func barn(_ fill: (inout Barn) -> Void = { _ in }) -> Record<Barn> {
    let record = Record(
      Barn {
        $0[Barn.ID_] = "b"; $0[Barn.NAME] = "North"; fill(&$0)
      },
      in: "barnDAO",
      x: x,
      mode: .VIEW
    )
    record.edit()
    return record
  }

  private func address(_ street: String, _ town: String) -> Address {
    Address {
      $0[Address.STREET] = street; $0[Address.TOWN] = town
    }
  }

  @Test func whatIsTypedInANestedRecordIsSavedWithItsOuterRecord() async throws
  {
    let barn = barn(), address = barn.nestedDraft(Barn.ADDRESS)
    #expect(!barn.isDirty, "a page that is only opened makes nothing")
    address.draft[Address.STREET] = "12 Barn Road"
    address.draft[Address.TOWN] = "Charlottetown"
    #expect(barn.changed.map(\.name) == ["address"])
    #expect(await barn.save())
    let saved = try #require(await memory.row("barnDAO", "b"))
    #expect(
      saved["address"]["town"] == "Charlottetown"
        && saved["address"]["class"] == "test.Address"
    )
  }

  @Test func aNewOneThatIsEmptiedAgainIsNotThere() {
    let barn = barn(), address = barn.nestedDraft(Barn.ADDRESS)
    address.draft[Address.TOWN] = "S"
    #expect(barn.draft[Barn.ADDRESS] != nil)
    address.draft[Address.TOWN] = ""
    #expect(barn.draft[Barn.ADDRESS] == nil && !barn.isDirty)
    address.draft[Address.TOWN] = "Souris"
    #expect(barn.draft[Barn.ADDRESS]?[Address.TOWN] == "Souris")
  }

  @Test func oneOfAListIsChangedAddedAndRemoved() {
    let barn = barn {
      $0[Barn.GATES] = [address("A", "Souris"), address("B", "Souris")]
    }

    func streets() -> [String] {
      barn.draft[Barn.GATES].map { $0[Address.STREET] }
    }
    barn.nestedDraft(Barn.GATES, at: 1).draft[Address.STREET] = "C"
    #expect(streets() == ["A", "C"])
    let new = barn.nestedDraft(Barn.GATES)
    new.draft[Address.STREET] = "D"
    new.draft[Address.STREET] = "DD"
    #expect(
      streets() == ["A", "C", "DD"],
      "it is one gate, also after more letters"
    )
    let gone = barn.nestedDraft(Barn.GATES, at: 0)
    gone.removeFromOuterRecord()
    gone.draft[Address.STREET] = "late"
    #expect(
      streets() == ["C", "DD"],
      "the keyboard may finish a word after the gate is gone"
    )
  }

  @Test func cancelGivesANestedRecordBack() {
    let barn = barn { $0[Barn.ADDRESS] = address("A", "Souris") }
    barn.nestedDraft(Barn.ADDRESS, at: 0).removeFromOuterRecord()
    #expect(barn.draft[Barn.ADDRESS] == nil && barn.isDirty)
    barn.cancel()
    #expect(barn.draft[Barn.ADDRESS]?[Address.STREET] == "A")
  }

  @Test func aWrongNestedRecordKeepsSaveOffOnlyWithAutoValidate() {
    let barn = barn()
    barn.nestedDraft(Barn.GATES).draft[Address.STREET] = "A"
    #expect(barn.isValid, "the model does not ask for right gates")
    let address = barn.nestedDraft(Barn.ADDRESS)
    address.draft[Address.STREET] = "12 Barn Road"
    #expect(!barn.canSave && barn.problem(Barn.ADDRESS) == .nested)
    address.draft[Address.TOWN] = "Souris"
    #expect(
      barn.canSave && barn.problem(Barn.ADDRESS) == nil,
      "a field that nobody sees asks for nothing"
    )
  }

  @Test func aNestedRecordWithNoNameIsNamedByItsValues() {
    #expect(
      Barn.ADDRESS.text(
        in: Barn { $0[Barn.ADDRESS] = address("12 Barn Road", "Souris") }
      ) == "12 Barn Road, Souris"
    )
    #expect(Address().nameWhenNested == "Address")
    #expect(
      Barn.ADDRESS.text(in: Barn()) == nil
        && Barn.GATES.text(in: Barn()) == nil,
      "there is no nested record, so nothing is shown"
    )
    #expect(
      Horse {
        $0.id = 1; $0.name = "Molly"
      }.nameWhenNested == "Molly"
    )
  }
}
