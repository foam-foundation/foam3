/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import Foundation
import Testing
@testable import FoamUI

/// A barn has gates, which point at it, and owners, through a junction.
private struct Barn: FObject, Identifiable {
  static let classInfo = ClassInfo(
    id: "test.Barn",
    label: "Barn",
    instances: ["test.Barn"]
  )
  static let ID_: Property<String> = Property("id", of: classInfo, value: "")
  static let properties: [any PropertyInfo] = [ID_]
  static let gates = Relationship<Barn>(
    "gates",
    label: "Gates",
    daoKey: "gateDAO",
    targetProperty: Gate.BARN_ID
  )
  static let owners = Relationship<Barn>(
    "owners",
    label: "Owners",
    daoKey: "ownerDAO",
    of: Owner.self,
    junctionDAOKey: "barnOwnerJunctionDAO",
    junction: BarnOwnerJunction.self,
    sourceProperty: BarnOwnerJunction.SOURCE_ID,
    targetProperty: BarnOwnerJunction.TARGET_ID
  )
  var instance_: Instance
  var id: String { self[Self.ID_] }
}

private struct Gate: FObject, Identifiable {
  static let classInfo = ClassInfo(
    id: "test.Gate",
    label: "Gate",
    instances: ["test.Gate"]
  )
  static let ID_: Property<String> = Property(
    "id",
    of: classInfo,
    value: "",
    visibility: Visibility(.HIDDEN)
  )
  static let NAME: Property<String> = Property(
    "name",
    of: classInfo,
    value: "",
    isRequired: true
  )
  static let BARN_ID: Property<String> = Property(
    "barnId",
    of: classInfo,
    value: "",
    view: .reference(daoKey: "barnDAO"),
    isRequired: true
  )
  static let properties: [any PropertyInfo] = [ID_, NAME, BARN_ID]
  static let sections: [SectionAxiom<Gate>] = [
    SectionAxiom(properties: properties)
  ]
  static let tableColumns: [any PropertyInfo] = [NAME]
  var instance_: Instance
  var id: String { self[Self.ID_] }
  var name: String {
    get { self[Self.NAME] }
    set { self[Self.NAME] = newValue }
  }
}

private struct Owner: FObject, Identifiable {
  static let classInfo = ClassInfo(
    id: "test.Owner",
    label: "Owner",
    instances: ["test.Owner"]
  )
  static let ID_: Property<String> = Property(
    "id",
    of: classInfo,
    value: "",
    visibility: Visibility(.HIDDEN)
  )
  static let NAME: Property<String> = Property(
    "name",
    of: classInfo,
    value: "",
    isRequired: true
  )
  static let properties: [any PropertyInfo] = [ID_, NAME]
  static let sections: [SectionAxiom<Owner>] = [
    SectionAxiom(properties: properties)
  ]
  static let tableColumns: [any PropertyInfo] = [NAME]
  var instance_: Instance
  var id: String { self[Self.ID_] }
  var name: String {
    get { self[Self.NAME] }
    set { self[Self.NAME] = newValue }
  }
}

private struct BarnOwnerJunction: FObject {
  static let classInfo = ClassInfo(
    id: "test.BarnOwnerJunction",
    label: "Barn Owner Junction",
    instances: ["test.BarnOwnerJunction"]
  )
  static let SOURCE_ID: Property<String> = Property(
    "sourceId",
    shortName: "s",
    of: classInfo,
    value: ""
  )
  static let TARGET_ID: Property<String> = Property(
    "targetId",
    shortName: "t",
    of: classInfo,
    value: ""
  )
  static let properties: [any PropertyInfo] = [SOURCE_ID, TARGET_ID]
  var instance_: Instance
}

/// Nobody can make one: only a class that extends it.
private struct Animal: FObject, Identifiable {
  static let classInfo = ClassInfo(
    id: "test.Animal",
    label: "Animal",
    isAbstract: true,
    instances: ["test.Cow"]
  )
  static let ID_: Property<String> = Property("id", of: classInfo, value: "")
  static let properties: [any PropertyInfo] = [ID_]
  var instance_: Instance
  var id: String { self[Self.ID_] }
}

/// A server in memory that can take a permission away, refuse the writes of a
/// DAO, or lose the answers to them.
private actor Farm: Box {
  let rows = MemoryBox([
    "barnDAO": ["north", "south"].map { id in Barn { $0[Barn.ID_] = id } },
    "gateDAO": (1...6).map { n in
      Gate {
        ($0[Gate.ID_], $0.name, $0[Gate.BARN_ID]) = (
          "g\(n)", "Gate \(n)", "north"
        )
      }
    },
    "ownerDAO": [Owner { ($0[Owner.ID_], $0.name) = ("o1", "Zoe") }],
    "menuDAO": ["gateDAO", "ownerDAO"].map {
      Menu(json: [
        "id": .string($0), "handler": ["config": ["daoKey": .string($0)]]
      ])!
    }
  ])
  var denied: Set<String> = []
  var refused: String?
  var lost: String?
  var findsLeft: Int?
  func deny(_ permissions: [String]) { denied = Set(permissions) }
  func refuse(_ daoKey: String?) { refused = daoKey }
  func breakConnection(afterFinds count: Int?) { findsLeft = count }
  func loseAnswers(_ daoKey: String?) { lost = daoKey }
  private(set) var puts: [String] = []

  func send(_ message: RPCMessage) async throws -> JSON {
    if message.name == "check" {
      return .bool(!denied.contains(message.args[0].text))
    }
    if message.name == "put_" { puts.append(message.service) }
    if message.name == "find_", let left = findsLeft {
      if left == 0 { throw URLError(.networkConnectionLost) }
      findsLeft = left - 1
    }
    if !message.isRead, message.service == refused {
      throw RemoteException(id: "AuthorizationException", message: "Not today.")
    }
    let answer = try await rows.send(message)
    if !message.isRead, message.service == lost {
      throw URLError(.networkConnectionLost)
    }
    return answer
  }
}

struct RelatedRowsTests {
  private let farm = Farm()
  private var x: Context {
    Context(
      box: farm,
      models: [
        "barnDAO": Barn.self, "gateDAO": Gate.self, "ownerDAO": Owner.self
      ]
    )
  }

  private let north = Barn { $0[Barn.ID_] = "north" }
  private func gates() -> Related<Gate> { Related(Barn.gates, of: north, x: x) }
  private func owners() -> Related<Owner> {
    Related(Barn.owners, of: north, x: x)
  }

  private func new<Of: FObject>(in related: Related<Of>) -> Record<Of> {
    Record(
      Of(),
      in: related.daoKey,
      x: x,
      mode: .CREATE,
      relationship: related.relationship
    )
  }

  /// An owner that is saved while its link is not.
  private func unlinked() async -> Record<Owner> {
    let owner = new(in: owners())
    owner.draft.name = "Mia"
    await farm.refuse("barnOwnerJunctionDAO")
    #expect(!(await owner.save()))
    await farm.refuse(nil)
    return owner
  }

  @Test(
    arguments: [
      ([], true, true), (["gate.create"], false, true),
      (["owner.create"], true, false),
      (["barnownerjunction.create"], true, false),
      (["barn.update.north"], true, false)
    ] as [([String], Bool, Bool)]
  )
  func newIsThereOnlyWithThePermissions(
    _ denied: [String],
    _ gate: Bool,
    _ owner: Bool
  ) async {
    await farm.deny(denied)
    let gates = gates(), owners = owners()
    #expect(!gates.canCreate && !owners.canCreate, "nobody has asked yet")
    await gates.load()
    await owners.load()
    #expect(gates.canCreate == gate && owners.canCreate == owner)
  }

  @Test func newIsNotThereWithoutTheMenu() async {
    let handler: JSON = [
      "config": [
        "daoKey": "gateDAO",
        "createPredicate": ["class": "foam.mlang.predicate.False"]
      ]
    ]
    await farm.rows.put("menuDAO", ["id": "gateDAO", "handler": handler])
    let gates = gates()
    await gates.load()
    #expect(!gates.canCreate, "the menu of the DAO offers no New")
  }

  @Test func newIsNotThereWhereTheRowCouldNotBeLinkedOrMade() async {
    let all = Set(Permission.allCases)
    let locked = Relationship<Barn>(
      "gates",
      label: "Gates",
      daoKey: "gateDAO",
      targetProperty: Gate.BARN_ID,
      canCreate: false
    )
    let paired = Relationship<Barn>(
      "owners",
      label: "Owners",
      daoKey: "ownerDAO",
      of: Owner.self,
      junctionDAOKey: "barnOwnerJunctionDAO",
      junction: BarnOwnerJunction.self,
      sourceProperty: BarnOwnerJunction.SOURCE_ID,
      targetProperty: BarnOwnerJunction.TARGET_ID,
      canCreate: false
    )
    #expect(
      await x.canCreate(
        Gate.self,
        daoKey: "gateDAO",
        within: all,
        in: Barn.gates.of(north)
      )
    )
    #expect(
      !(await x.canCreate(
        Gate.self,
        daoKey: "gateDAO",
        within: all,
        in: locked.of(north)
      ))
    )
    #expect(
      !(await x.canCreate(
        Owner.self,
        daoKey: "ownerDAO",
        within: all,
        in: paired.of(north)
      ))
    )
    #expect(!(await x.canCreate(Animal.self, daoKey: "animalDAO", within: all)))
  }

  @Test func theFormHasTheReferenceAndNobodyCanChangeIt() {
    let gate = new(in: gates())
    #expect(
      gate.draft[Gate.BARN_ID] == "north" && !gate.isDirty,
      "nothing is typed, so the form closes without a question"
    )
    #expect(
      gate.visibility(of: Gate.BARN_ID) == .DISABLED
        && !gate.isEditable(Gate.BARN_ID) && gate.isEditable(Gate.NAME)
    )
    #expect(
      Record(Gate(), in: "gateDAO", x: x, mode: .CREATE).isEditable(
        Gate.BARN_ID
      ),
      "in the list of all gates a person chooses the barn"
    )
  }

  @Test func aNewRowPointsAtTheRecord() async throws {
    let gates = gates(), gate = new(in: gates)
    gate.draft.name = "Back gate"
    gate.draft[Gate.BARN_ID] = "south"
    #expect(await gate.save() && gate.mode == .VIEW)
    #expect(
      await farm.rows.row("gateDAO", gate.data.id)?["barnId"] == "north",
      "the reference is set again at Save"
    )
  }

  @Test func aNewRowIsShownAlsoAfterTheFirstFew() async {
    let gates = gates(), gate = new(in: gates)
    await gates.load()
    gate.draft.name = "Yard"
    #expect(await gate.save())
    await gates.load(made: gate.data.key)
    #expect(
      gates.rows.map(\.object.name) == [
        "Gate 1", "Gate 2", "Gate 3", "Gate 4", "Gate 5", "Yard"
      ]
    )
    let all = DAOList<Gate>(
      x.dao("gateDAO"),
      among: { [x, north] in try await Barn.gates.of(north).predicate(x) }
    )
    await all.load()
    #expect(all.rows.count == 7)
    await farm.rows.remove("gateDAO", gate.data.id)
    await gates.load()
    #expect(gates.rows.count == 5, "it is gone when somebody deletes it")
  }

  @Test func aNewRowGetsItsRowInTheJunction() async throws {
    let owners = owners(), owner = new(in: owners)
    owner.draft.name = "Mia"
    #expect(await owner.save() && owner.mode == .VIEW && !owner.isUnlinked)
    #expect(await farm.puts == ["ownerDAO", "barnOwnerJunctionDAO"])
    await owners.load(made: owner.data.key)
    #expect(owners.rows.map(\.object.name) == ["Mia"], "Zoe owns another barn")
  }

  @Test func afterAFailedLinkSaveMakesTheLinkAndNoSecondRow() async {
    let owner = await unlinked()
    #expect(
      owner.isUnlinked && owner.refusal is RemoteException
        && owner.mode == .EDIT,
      "the row is there, so the form stays open to change it"
    )
    #expect(!owner.isDirty && owner.canSave)
    #expect(await owner.save() && !owner.isUnlinked && owner.mode == .VIEW)
    #expect(
      await farm.puts == [
        "ownerDAO", "barnOwnerJunctionDAO", "barnOwnerJunctionDAO"
      ]
    )
    #expect(await farm.rows.count("ownerDAO") == 2)
    #expect(
      await farm.rows.row("barnOwnerJunctionDAO", "north-" + owner.data.id)
        != nil
    )
  }

  @Test func whatIsTypedAfterAFailedLinkIsSavedWithIt() async {
    let owner = await unlinked()
    owner.draft.name = "Mia Green"
    #expect(await owner.save())
    #expect(
      await farm.rows.row("ownerDAO", owner.data.id)?["name"] == "Mia Green"
    )
    #expect(await farm.rows.count("ownerDAO") == 2)
    #expect(await farm.rows.count("barnOwnerJunctionDAO") == 1)
  }

  @Test func aRowWithoutItsLinkIsNotShown() async {
    let owner = await unlinked(), owners = owners()
    await owners.load(made: owner.data.key)
    #expect(owners.rows.isEmpty)
  }

  /// An owner that the server has, while the phone got no answer.
  private func unanswered() async -> Record<Owner> {
    let owner = new(in: owners())
    owner.draft.name = "Mia"
    await farm.loseAnswers("ownerDAO")
    #expect(!(await owner.save()))
    await farm.loseAnswers(nil)
    return owner
  }

  @Test func afterALostAnswerCancelCanSayThatTheRowMayBeThere() async {
    let owner = await unanswered()
    #expect(owner.mayBeSaved && owner.mode == .CREATE && !owner.isUnlinked)
    owner.draft.name = ""
    #expect(owner.isUnsaved, "Cancel asks also when nothing is typed any more")
    owner.draft.name = "Mia"
    #expect(await owner.save() && !owner.mayBeSaved)
    let refused = new(in: owners())
    refused.draft.name = "Noah"
    await farm.refuse("ownerDAO")
    #expect(
      !(await refused.save()) && !refused.mayBeSaved,
      "the server said no, so there is no row"
    )
  }

  @Test(arguments: [0, 1])
  func aSecondBreakLeavesTheFormReadyToSaveAgain(_ finds: Int) async {
    let owner = await unanswered()
    await farm.breakConnection(afterFinds: finds)
    await farm.refuse("barnOwnerJunctionDAO")
    #expect(!(await owner.save()))
    #expect(
      owner.canSave && owner.isUnsaved && owner.isUnlinked == (finds == 1),
      "Save stays on, and Cancel asks"
    )
    await farm.breakConnection(afterFinds: nil)
    await farm.refuse(nil)
    #expect(await owner.save())
    #expect(await farm.rows.count("ownerDAO") == 2)
    #expect(await farm.rows.count("barnOwnerJunctionDAO") == 1)
  }

  @Test func aRefusedChangeAfterALostAnswerStillSaysThatTheLinkIsMissing() async
  {
    let owner = await unanswered()
    owner.draft.name = "Mia Green"
    await farm.refuse("ownerDAO")
    #expect(!(await owner.save()))
    #expect(owner.isUnlinked && owner.canSave)
  }

  @Test(arguments: ["ownerDAO", "barnOwnerJunctionDAO"])
  func aLostAnswerMakesNothingTwice(_ daoKey: String) async {
    let owner = new(in: owners())
    owner.draft.name = "Mia"
    await farm.loseAnswers(daoKey)
    #expect(!(await owner.save()))
    await farm.loseAnswers(nil)
    #expect(await owner.save())
    #expect(await farm.rows.count("ownerDAO") == 2)
    #expect(await farm.rows.count("barnOwnerJunctionDAO") == 1)
  }
}
