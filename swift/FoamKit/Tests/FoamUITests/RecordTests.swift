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

/// A server that answers when a test opens it, and drops a call when nobody
/// waits for its answer, as URLSession does.
private actor SlowServer: Box {
  let rows: MemoryBox
  private(set) var isCalled = false
  private var isOpen = false
  init(rows: MemoryBox) { self.rows = rows }
  func open() { isOpen = true }

  func send(_ message: RPCMessage) async throws -> JSON {
    isCalled = true
    while !isOpen { try await Task.sleep(for: .milliseconds(1)) }
    return try await rows.send(message)
  }
}

/// A server in memory that can refuse a person, and that answers which
/// permissions they have.
private actor Shop: Box {
  let rows = MemoryBox([
    "barnDAO": [
      Barn {
        $0.id = "north"; $0.name = "North"
      },
      Barn {
        $0.id = "south"; $0.name = "South"
      }
    ],
    "signDAO": (1...7).map { n in
      Sign {
        $0.id = "t\(n)"; $0.barnId = "north"; $0.label = "rope-\(n)";
        $0.description = n == 3 ? "Fire" : ""
      }
    },
    "userDAO": [(1, "zoe"), (2, "mia"), (3, "adam")].map { row in
      User { ($0.id, $0.userName) = row }
    },
    "gateDAO": (1...7).map { n in
      Gate {
        $0.id = "g\(n)"; $0.barnId = n == 7 ? "south" : "north";
        $0.name = "Gate \(n)"
      }
    },
    "postDAO": [(2, "By the stall"), (0, "Zebra crossing"), (1, "Mucking out")]
      .map { row in
        Post {
          ($0.id, $0.fenceId, $0.ordinal, $0.text) = (
            "p\(9 - row.0)", "f1", row.0, row.1
          )
        }
      },
    "visitDAO": (1...3).map { n in
      Visit {
        ($0.id, $0.created) = (
          "v\(n)", Date(timeIntervalSince1970: Double(n) * 86_400)
        )
      }
    },
    "visitSignJunctionDAO": [
      ("v1", "t2"), ("v1", "t5"), ("v2", "t1"), ("v3", "t1")
    ].map { pair in VisitSignJunction { ($0.sourceId, $0.targetId) = pair } },
    "menuDAO": [
      Menu(json: [
        "id": "b", "label": "Barns",
        "handler": [
          "config": [
            "daoKey": "barnDAO",
            "createPredicate": ["class": "foam.mlang.predicate.False"]
          ]
        ]
      ])!,
      Menu(json: [
        "id": "a", "label": "All signs",
        "handler": ["config": ["daoKey": "signDAO"]]
      ])!,
      Menu(json: [
        "id": "c", "label": "Board",
        "handler": ["config": ["daoKey": "troughDAO"]]
      ])!,
      Menu(json: ["id": "d", "label": "Reader", "handler": ["view": "x"]])!
    ]
  ])
  private(set) var asked: [RPCMessage] = []
  private var refusal: (any Error)?
  func refuse(_ error: (any Error)?) { refusal = error }
  /// It makes the change, and the answer does not come back.
  private var lost: (any Error)?
  func loseAnswers(_ error: (any Error)?) { lost = error }
  var puts: [JSON] {
    asked.filter { $0.name == "put_" }.map { $0.args[0]["id"] }
  }

  func send(_ message: RPCMessage) async throws -> JSON {
    try Task.checkCancellation()
    asked.append(message)
    if message.name == "check" {
      return .bool(message.args[0] == "sign.update.t3")
    }
    if !message.isRead, let refusal { throw refusal }
    let answer = try await rows.send(message)
    if !message.isRead, let lost { throw lost }
    return answer
  }
}

/// Its second section is there only for a loud one, and must be filled then.
private struct Bell: FObject, Identifiable {
  static let classInfo = ClassInfo(
    id: "test.Bell",
    label: "Bell",
    instances: ["test.Bell"]
  )
  static let ID_: Property<String> = Property("id", of: classInfo, value: "")
  static let IS_LOUD: Property<Bool> = Property(
    "isLoud",
    of: classInfo,
    value: false
  )
  static let WARNING: Property<String> = Property(
    "warning",
    of: classInfo,
    value: "",
    isRequired: true
  )
  static let FIRST_TOLL: Property<Int> = Property(
    "firstToll",
    of: classInfo,
    value: 0
  )
  static let LAST_TOLL: Property<Int> = Property(
    "lastToll",
    of: classInfo,
    value: 0,
    checks: [
      ModelFunction(
        "order",
        in: ModelFunctions(
          "function callModelFunction(name, row) { var r = JSON.parse(row); return JSON.stringify(r.lastToll < r.firstToll && 'backwards'); }"
        ),
        reads: [FIRST_TOLL, LAST_TOLL]
      )
    ]
  )
  static let TOLLS: Property<Int> = Property(
    "tolls",
    of: classInfo,
    value: 0,
    expression: ModelFunction(
      "tolls",
      in: ModelFunctions(
        "function callModelFunction(name, row) { var r = JSON.parse(row); return JSON.stringify(r.lastToll - r.firstToll); }"
      ),
      reads: [FIRST_TOLL, LAST_TOLL]
    )
  )
  /// Its DAO is not in this app.
  static let TOWER: Property<String> = Property(
    "tower",
    of: classInfo,
    value: "",
    view: .reference(daoKey: "towerDAO"),
    isRequired: true
  )
  static let properties: [any PropertyInfo] = [
    ID_, IS_LOUD, WARNING, FIRST_TOLL, LAST_TOLL, TOLLS, TOWER
  ]
  static let sections: [SectionAxiom<Bell>] = [
    SectionAxiom(properties: [IS_LOUD, FIRST_TOLL, LAST_TOLL, TOWER]),
    SectionAxiom(
      title: "Loud",
      properties: [WARNING],
      isAvailable: ModelFunction(
        "loud",
        in: ModelFunctions(
          "function callModelFunction(name, row) { return JSON.stringify(JSON.parse(row).isLoud); }"
        ),
        reads: [IS_LOUD]
      )
    )
  ]
  var instance_: Instance
  var id: String { self[Self.ID_] }
}

struct RecordTests {
  private let shop = Shop()
  private var x: Context { Context(box: shop, models: Context.served) }
  private func record(_ mode: ControllerMode, _ id: String = "t3") async throws
    -> Record<Sign>
  {
    let row = mode == .CREATE ? nil : try await x.signDAO.find(id)
    return Record(row ?? Sign(), in: "signDAO", x: x, mode: mode)
  }

  @Test func aNewRowIsSavedOnceItIsRight() async throws {
    let new = try await record(.CREATE)
    #expect(!new.canSave)
    new.draft.label = "fire-safety"
    #expect(!new.canSave, "it still has no project")
    new.draft.barnId = "north"
    #expect(new.canSave)
    new.draft.label = String(repeating: "a", count: 81)
    #expect(!new.canSave, "the model allows 80 at most")
    new.draft.label = "fire-safety"
    #expect(await new.save())
    #expect(await shop.rows.count("signDAO") == 8)
  }

  /// A new row that the server has while the phone does not know it.
  private func lost(_ error: any Error = URLError(.networkConnectionLost))
    async throws -> Record<Sign>
  {
    let new = try await record(.CREATE)
    (new.draft.label, new.draft.barnId) = ("fire-safety", "north")
    await shop.loseAnswers(error)
    #expect(!(await new.save()))
    await shop.loseAnswers(nil)
    #expect(await shop.rows.count("signDAO") == 8)
    return new
  }

  @Test(
    arguments: [
      URLError(.networkConnectionLost), NotAFoamServer(),
      RemoteException(id: "a.b", message: "A rule after the save failed.")
    ] as [any Error]
  )
  func aNewRowWhoseAnswerIsLostIsSavedOnce(_ error: any Error) async throws {
    let new = try await lost(error)
    #expect(new.canSave)
    #expect(await new.save())
    #expect(await shop.rows.count("signDAO") == 8)
    #expect(
      await shop.puts.count == 1,
      "it is there already, so nothing is sent again"
    )
    #expect(
      new.mode == .VIEW && !new.data.id.isEmpty
        && new.data.label == "fire-safety"
    )
  }

  @Test func whatIsTypedAfterALostAnswerChangesTheRowThatIsThere() async throws
  {
    let new = try await lost(),
      id = try #require(
        await x.signDAO.where(EQ(Sign.LABEL, "fire-safety")).select().first
      ).id
    var theirs = try #require(await x.signDAO.find(id))
    theirs.barnId = "south"
    try await x.signDAO.put(theirs)
    new.draft.description = "In case of fire"
    #expect(await new.save())
    let saved = try #require(await shop.rows.row("signDAO", id))
    #expect(
      saved["description"] == "In case of fire" && saved["barnId"] == "south",
      "and what somebody else changed stays"
    )
    #expect(await shop.rows.count("signDAO") == 8)
  }

  @Test func aNewRowThatNeverArrivedIsSentAgainWithItsId() async throws {
    for error: any Error in [
      URLError(.notConnectedToInternet),
      RemoteException(
        id: "a.b",
        message: "There is already a sign named smoke."
      )
    ] {
      let new = try await record(.CREATE),
        before = await shop.rows.count("signDAO")
      (new.draft.label, new.draft.barnId) = ("smoke", "north")
      await shop.refuse(error)
      #expect(!(await new.save()) && new.mode == .CREATE)
      await shop.refuse(nil)
      #expect(await new.save())
      #expect(await shop.rows.count("signDAO") == before + 1)
      let ids = await shop.puts.suffix(2)
      #expect(ids.first == ids.last, "the first may still be on its way")
    }
  }

  @Test func aNewRowThatWasSavedIsAnOldRowFromThenOn() async throws {
    let new = try await record(.CREATE)
    (new.draft.label, new.draft.barnId) = ("smoke", "north")
    #expect(await new.save())
    new.edit()
    new.draft.label = "smoke-alarm"
    #expect(await new.save())
    var theirs = new.data
    theirs.label = "smoke-detector"
    try await x.signDAO.put(theirs)
    new.edit()
    new.draft.description = "In the hay storage"
    #expect(await new.save(), "nobody else changed the description")
    #expect(
      new.data.label == "smoke-detector"
        && new.data.description == "In the hay storage"
    )
  }

  @Test func aNewRowThatTheServerNumbersMayBeThereAlready() async throws {
    let new = Record(Horse(), in: "horseDAO", x: x, mode: .CREATE)
    new.draft[Horse.NAME] = "Stall"
    await shop.refuse(URLError(.notConnectedToInternet))
    #expect(
      !(await new.save()) && new.refusal is URLError,
      "nothing was sent, so a second try is safe"
    )
    await shop.refuse(nil)
    await shop.loseAnswers(URLError(.timedOut))
    #expect(!(await new.save()) && new.refusal is AnswerLost)
  }

  @Test func aFieldShowsWhatIsWrongOnlyAfterThePersonWasInIt() async throws {
    let new = try await record(.CREATE)
    #expect(new.problem(Sign.LABEL) == nil)
    new.leave(Sign.LABEL)
    #expect(new.problem(Sign.LABEL) == .required)
  }

  private func related<Of: FObject, Target: FObject>(
    _ name: String,
    _ row: Of,
    as _: Target.Type
  ) throws -> Related<Target> {
    Related(
      try #require(Of.relationships.first { $0.name == name }),
      of: row,
      x: x
    )
  }

  @Test func aBarnHasItsGates() async throws {
    let gates = try related(
      "gates",
      try #require(await x.barnDAO.find("north")),
      as: Gate.self
    )
    await gates.load()
    #expect(
      gates.rows.map(\.object.name) == (1...5).map { "Gate \($0)" }
        && gates.hasMore
    )
    let all = DAOList<Gate>(
      x.gateDAO,
      among: { [x] in try await gates.relationship.predicate(x) }
    )
    await all.load()
    #expect(all.rows.count == 6, "the one of the south barn is not there")
    all.query.text = "7"
    await all.load()
    #expect(all.rows.isEmpty, "a search stays among them")
  }

  @Test func aVisitHasItsSignsAndASignItsVisits() async throws {
    let signs = try related("signs", Visit { $0.id = "v1" }, as: Sign.self),
      visits = try related("visits", Sign { $0.id = "t1" }, as: Visit.self)
    await signs.load()
    #expect(signs.rows.map(\.object.id) == ["t2", "t5"])
    await visits.load()
    #expect(
      visits.rows.map(\.object.id) == ["v3", "v2"],
      "the newest first, because no short text names them"
    )
    let unused = try related("visits", Sign { $0.id = "t7" }, as: Visit.self)
    await unused.load()
    #expect(
      unused.rows.isEmpty && unused.isLoaded && !unused.hasMore
        && unused.problem == nil
    )
  }

  @Test func postsAreInTheOrderOfTheirFence() async throws {
    let posts = try related("posts", Fence { $0.id = "f1" }, as: Post.self)
    await posts.load()
    #expect(
      posts.rows.map(\.object.ordinal) == [0, 1, 2],
      "the model names the number before the text"
    )
  }

  @Test func aRelatedRowAllowsWhatTheMenuOfItsDAOAllows() async {
    #expect(
      await SharedMenus(x: x).allows("barnDAO")
        == Set(Permission.allCases).subtracting([.create])
    )
    #expect(
      await SharedMenus(x: x).allows("signDAO") == Set(Permission.allCases)
    )
    #expect(
      await SharedMenus(x: x).allows("gateDAO") == [],
      "with no menu it is only read"
    )
  }

  /// A page keeps the permissions that it was opened with.
  @Test func aRelatedRowWaitsForThePermissions() async throws {
    let signs = try related("signs", Visit { $0.id = "v1" }, as: Sign.self)
    await signs.list.load()
    #expect(
      signs.rows.isEmpty && !signs.isLoaded,
      "a row could be opened before its permissions are known"
    )
    await signs.load()
    #expect(
      signs.rows.count == 2
        && signs.allows == Set(Permission.allCases).subtracting([.import]),
      "the rows of a file would not be linked to the visit"
    )
    let left = Task { await signs.load() }
    left.cancel()
    await left.value
    #expect(
      signs.allows == Set(Permission.allCases).subtracting([.import]),
      "a person who leaves the page keeps their permissions"
    )
  }

  @Test func aRowShowsNoBareNumber() {
    let post = Post {
      ($0.paintedNumber, $0.ordinal, $0.height, $0.text) = (
        "12", 11, 3, "Every post is painted in spring."
      )
    }
    #expect(
      RowSummary(object: post, daoKey: "").others.map(\.name) == [
        "type", "text"
      ]
    )
  }

  @Test func usersAreSortedByTheirNameAndNotByTheirId() async {
    let users = DAOList<User>(x.userDAO)
    await users.load()
    #expect(users.rows.map(\.object.userName) == ["adam", "mia", "zoe"])
  }

  @Test func aHiddenSectionRequiresNothing() {
    let bell = Record(Bell(), in: "bellDAO", x: x, mode: .VIEW)
    bell.edit()
    bell.draft[Bell.ID_] = "b"
    #expect(
      bell.sections.count == 1 && bell.canSave,
      "nobody can choose a tower here, so the form does not wait for one"
    )
    bell.draft[Bell.IS_LOUD] = true
    #expect(
      bell.sections.map(\.element.title) == ["", "Loud"] && !bell.canSave,
      "now its field must be filled"
    )
  }

  @Test func aCheckThatFailsBecauseOfAnotherFieldIsShownAtItsOwn() {
    let bell = Record(
      Bell { $0[Bell.LAST_TOLL] = 3 },
      in: "bellDAO",
      x: x,
      mode: .VIEW
    )
    bell.edit()
    bell.draft[Bell.FIRST_TOLL] = 9
    #expect(
      bell.problem(Bell.LAST_TOLL) == nil,
      "the person is still in the first field"
    )
    bell.leave(Bell.FIRST_TOLL)
    #expect(
      bell.problem(Bell.LAST_TOLL) == .message("backwards") && !bell.canSave
    )
  }

  @Test func aWorkedOutValueFollowsAndIsNotSaved() {
    let bell = Record(
      Bell {
        $0[Bell.FIRST_TOLL] = 2; $0[Bell.LAST_TOLL] = 5
      },
      in: "bellDAO",
      x: x,
      mode: .EDIT
    )
    bell.draft[Bell.LAST_TOLL] = 9
    #expect(bell.draft[Bell.TOLLS] == 7)
    #expect(bell.changed.map(\.name) == ["lastToll"])
    bell.draft[Bell.TOLLS] = 1
    #expect(
      bell.changed.map(\.name) == ["lastToll", "tolls"],
      "one that a person types is theirs"
    )
    bell.draft[Bell.TOLLS] = 3
    #expect(
      bell.changed.map(\.name) == ["lastToll", "tolls"],
      "also when it is what was worked out before"
    )
  }

  @Test func aSavedValueThatIsWrongShowsWhySaveIsOff() {
    let person = Record(
      User {
        $0.firstName = "Ana 2"; $0.email = "ana@example.com"
      },
      in: "userDAO",
      x: x,
      mode: .VIEW
    )
    person.edit()
    #expect(person.problem(User.FIRST_NAME) == nil, "nothing is changed yet")
    person.draft.email = "ana@barn.example"
    #expect(!person.canSave)
    guard case .message = person.problem(User.FIRST_NAME) else {
      Issue.record("Save is off without a reason"); return
    }
  }

  /// `User.firstName.validateObj` of foam3, as it is in the model.
  @Test func aFunctionOfTheModelGivesItsOwnMessage() {
    let person = Record(
      User { $0.firstName = "Ana" },
      in: "userDAO",
      x: x,
      mode: .VIEW
    )
    person.edit()
    #expect(person.problem(User.FIRST_NAME) == nil)
    person.draft.firstName = "Ana<b>"
    person.leave(User.FIRST_NAME)
    guard case .message(let message) = person.problem(User.FIRST_NAME) else {
      Issue.record("the function gives no message"); return
    }
    #expect(message.contains("<") && message.contains(">"))
    #expect(!person.canSave)
  }

  @Test func whatSomebodyElseChangedInAnotherFieldStays() async throws {
    let sign = try await record(.VIEW)
    sign.edit()
    sign.draft.description = "Fire and smoke"
    var theirs = try #require(try await x.signDAO.find("t3"))
    theirs.label = "fire"
    try await x.signDAO.put(theirs)
    #expect(await sign.save())
    let saved = try #require(try await x.signDAO.find("t3"))
    #expect(saved.label == "fire")
    #expect(saved.description == "Fire and smoke")
    #expect(sign.mode == .VIEW)
  }

  @Test func whatSomebodyElseChangedInTheSameFieldIsShownBeforeItIsReplaced()
    async throws
  {
    let sign = try await record(.VIEW)
    sign.edit()
    sign.draft.description = "Fire and smoke"
    var theirs = try #require(try await x.signDAO.find("t3"))
    theirs.description = "Fire and water"
    theirs.label = "fire"
    try await x.signDAO.put(theirs)
    #expect(!(await sign.save()))
    #expect(
      try await x.signDAO.find("t3")?.description == "Fire and water",
      "nothing is saved yet"
    )
    #expect(message(for: try #require(sign.refusal)).contains("Fire and water"))
    #expect(
      sign.draft.description == "Fire and smoke",
      "what was typed is still there"
    )
    #expect(sign.draft.label == "fire", "and the rest is the newest row")
    #expect(await sign.save(), "now the person knows")
    #expect(try await x.signDAO.find("t3")?.description == "Fire and smoke")
  }

  @Test func anIdIsNeverShownForWhatSomebodyElseChose() async throws {
    let sign = try await record(.VIEW)
    sign.edit()
    sign.draft.barnId = "south"
    var theirs = try #require(try await x.signDAO.find("t3"))
    theirs.barnId = "a1b2c3"
    try await x.signDAO.put(theirs)
    #expect(!(await sign.save()))
    let shown = message(for: try #require(sign.refusal))
    #expect(shown.contains(Sign.BARN_ID.label) && !shown.contains("a1b2c3"))
  }

  @Test func theSameChangeByTwoPeopleIsNoQuestion() async throws {
    let sign = try await record(.VIEW)
    sign.edit()
    sign.draft.description = "Smoke"
    var theirs = try #require(try await x.signDAO.find("t3"))
    theirs.description = "Smoke"
    try await x.signDAO.put(theirs)
    #expect(await sign.save())
  }

  @Test func anOpenedRecordIsReadAgain() async throws {
    let sign = try await record(.VIEW)
    var theirs = try #require(try await x.signDAO.find("t3"))
    theirs.label = "fire"
    try await x.signDAO.put(theirs)
    await sign.load()
    #expect(sign.data.label == "fire" && sign.canUpdate)
    sign.edit()
    sign.draft.label = "smoke"
    await sign.load()
    #expect(sign.draft.label == "smoke", "not while a person types")
  }

  @Test func aSaveDoesNotStartFromACachedRow() async throws {
    let old = Sign {
      $0.id = "t3"; $0.barnId = "north"; $0.label = "cached";
      $0.description = "Fire"
    }
    let cached = MemoryBox(["signDAO": [old]])
    struct Cached: Box {
      let rows: MemoryBox, live: any Box
      func send(_ message: RPCMessage) async throws -> JSON {
        try await rows.send(message)
      }
    }
    let sign = Record(
      old,
      in: "signDAO",
      x: Context(box: Cached(rows: cached, live: shop), models: Context.served),
      mode: .VIEW
    )
    sign.edit()
    sign.draft.description = "Smoke"
    #expect(await sign.save())
    #expect(
      sign.data.label == "rope-3",
      "the label is the server's, not the cached one"
    )
  }

  @Test func anActionIsSavedOnTopOfTheNewestRow() async throws {
    let sign = try await record(.VIEW)
    var newer = try #require(await x.signDAO.find("t3"))
    newer.description = "Typed by Mia"
    _ = try await x.signDAO.put(newer)
    #expect(
      await sign.run(
        Action("paint", label: "Paint") { data, _ in data.label = "red" }
      )
    )
    let saved = try #require(await x.signDAO.find("t3"))
    #expect(saved.label == "red" && saved.description == "Typed by Mia")
    #expect(sign.data.label == "red" && !sign.isDirty)
  }

  @Test func anActionKeepsWhatIsSavedWhileItRuns() async throws {
    let sign = try await record(.VIEW)
    let paint = Action<Sign>("paint", label: "Paint") { data, x in
      var newer = try #require(await x.signDAO.find("t3"))
      newer.description = "Typed by Mia"
      _ = try await x.signDAO.put(newer)
      data.label = "red"
    }
    #expect(await sign.run(paint))
    let saved = try #require(await x.signDAO.find("t3"))
    #expect(saved.label == "red" && saved.description == "Typed by Mia")
  }

  @Test func anActionThatIsRefusedChangesNothingOnThePage() async throws {
    let sign = try await record(.VIEW)
    await shop.refuse(RemoteException(id: "a.b", message: "No."))
    #expect(
      !(await sign.run(
        Action("paint", label: "Paint") { data, _ in data.label = "red" }
      ))
    )
    #expect(sign.data.label == "rope-3" && sign.refusal != nil)
    #expect(!sign.isDirty)
  }

  @Test func anActionThatSomebodyElseDidIsNotDoneAgain() async throws {
    let sign = try await record(.VIEW)
    let isRope = ModelFunction(
      "isRope",
      in: ModelFunctions(
        "function callModelFunction(name, row) { return JSON.stringify(JSON.parse(row).label === 'rope-3'); }"
      ),
      reads: [Sign.LABEL]
    )
    var newer = try #require(await x.signDAO.find("t3"))
    newer.label = "red"
    _ = try await x.signDAO.put(newer)
    let puts = await shop.puts.count
    await sign.run(
      Action("paint", label: "Paint", isAvailable: isRope) { data, _ in
        data.label = "blue"
      }
    )
    #expect(sign.data.label == "red")
    #expect(await shop.puts.count == puts)
  }

  @Test func anActionThatCallsTheServerShowsWhatTheServerDid() async throws {
    let sign = try await record(.VIEW)
    await sign.run(
      Action("paint", label: "Paint") { data, x in
        var row = data
        row.label = "red"
        _ = try await x.signDAO.put(row)
      }
    )
    #expect(sign.data.label == "red")
    #expect(await shop.puts.count == 1, "the old row is not put over it")
  }

  @Test func aRemovedRowIsGone() async throws {
    #expect(await (try record(.VIEW)).remove())
    #expect(await shop.rows.row("signDAO", "t3") == nil)
  }

  @Test func aRowThatWasDeletedMeanwhileDoesNotComeBack() async throws {
    let sign = try await record(.VIEW)
    sign.edit()
    sign.draft.label = "smoke"
    await shop.rows.remove("signDAO", "t3")
    #expect(!(await sign.save()))
    #expect(sign.refusal is RowIsGone)
    #expect(await shop.rows.row("signDAO", "t3") == nil)
    #expect(sign.draft.label == "smoke", "what was typed is still there")
  }

  @Test func aRefusalKeepsWhatWasTypedAndShowsTheServersMessage() async throws {
    let sign = try await record(.VIEW)
    sign.edit()
    sign.draft.label = "smoke"
    await shop.refuse(
      RemoteException(
        id: "a.b",
        message: "There is already a sign named smoke."
      )
    )
    #expect(!(await sign.save()))
    #expect(sign.mode == .EDIT)
    #expect(sign.draft.label == "smoke")
    #expect(
      message(for: try #require(sign.refusal))
        == "There is already a sign named smoke."
    )
    #expect(!sign.isBusy)
  }

  @Test func backToTheSameValueIsNoChange() async throws {
    let sign = try await record(.VIEW, "t1")
    sign.edit()
    sign.draft.description = "a"
    #expect(sign.isDirty)
    sign.draft.description = ""
    #expect(!sign.isDirty)
  }

  @Test func aPersonSeesTheButtonsTheyHaveThePermissionFor() async throws {
    let sign = try await record(.VIEW)
    await sign.readPermissions()
    #expect(sign.canUpdate)
    #expect(!sign.canRemove)
  }
}

struct ListTests {
  private let shop = Shop()
  private var x: Context { Context(box: shop, models: Context.served) }

  @Test func rowsComeAPageAtATime() async {
    let list = DAOList<Sign>(x.dao("signDAO"), pageSize: 3)
    await list.load()
    #expect(list.rows.count == 3 && list.hasMore)
    await list.loadMore()
    await list.loadMore()
    #expect(list.rows.map(\.id) == (1...7).map { "t\($0)" })
    #expect(!list.hasMore)
  }

  @Test func aListThatIsReadAgainKeepsItsLength() async {
    let list = DAOList<Sign>(x.dao("signDAO"), pageSize: 3)
    await list.load()
    await list.loadMore()
    await list.load()
    #expect(list.rows.count == 6 && list.hasMore)
    list.query.text = "rope"
    await list.load()
    #expect(list.rows.count == 3, "another query starts from the top")
  }

  @Test func onePageIsReadOnceForAllWhoWantIt() async {
    let list = DAOList<Sign>(x.dao("signDAO"), pageSize: 3)
    await list.load()
    async let one: Void = list.loadMore()
    async let two: Void = list.loadMore()
    _ = await (one, two)
    #expect(list.rows.count == 6)
    #expect(await shop.asked.count == 2)
  }

  @Test func theServerSearchesAndSorts() async {
    let list = DAOList<Sign>(x.dao("signDAO"))
    list.query.text = " fire "
    await list.load()
    #expect(list.rows.map(\.id) == ["t3"])
    list.query = .init(order: [ColumnOrder(column: "label", order: .reverse)])
    await list.load()
    #expect(list.rows.first?.id == "t7")
  }

  @Test func aListCanOfferLessThanThePersonMayDo() async throws {
    let row = try #require(try await x.signDAO.find("t3"))
    let free = Record(row, in: "signDAO", x: x, mode: .VIEW),
      fixed = Record(row, in: "signDAO", x: x, mode: .VIEW, allows: [.create])
    await free.readPermissions()
    await fixed.readPermissions()
    #expect(free.canUpdate, "the server allows it")
    #expect(!fixed.canUpdate)
  }

  @Test func aMenuIsAScreenWhenTheAppKnowsItsDAO() async throws {
    let menus = try await DAOMenus.menus(x)
    #expect(menus.map(\.label) == ["All signs", "Barns"])
    #expect(
      menus.compactMap { $0.config?.allows } == [
        Set(Permission.allCases),
        Set(Permission.allCases).subtracting([.create])
      ]
    )
  }

  @Test func aRowThatGoesAwayDoesNotTakeTheNamesOfTheOthersAlong() async {
    let server = SlowServer(
      rows: MemoryBox([
        "barnDAO": [Barn { ($0.id, $0.name) = ("south", "South") }]
      ])
    )
    let
      names = ReferenceNames(
        x: Context(box: server, models: ["barnDAO": Barn.self])
      ), south = ReferenceNames.Target(daoKey: "barnDAO", id: "south")
    let first = Task { await names.want(south) }
    while await !server.isCalled { await Task.yield() }
    // the second row of the same barn waits for the call that is on its way
    await names.want(south)
    first.cancel()
    await server.open()
    let end = ContinuousClock.now + .seconds(5)
    while names.names.isEmpty, .now < end {
      try? await Task.sleep(for: .milliseconds(1))
    }
    #expect(names.names[south] == "South")
  }

  @Test func theNamesOfOneScreenAreReadInOneCall() async {
    let names = ReferenceNames(x: x)
    let north = ReferenceNames.Target(daoKey: "barnDAO", id: "north"),
      south = ReferenceNames.Target(daoKey: "barnDAO", id: "south")
    async let one: Void = names.want(north)
    async let two: Void = names.want(south)
    async let same: Void = names.want(north)
    _ = await (one, two, same)
    await names.want(north)
    #expect(names.names == [north: "North", south: "South"])
    #expect(await shop.asked.count == 1)
  }
}

struct TextsTests {
  @Test func aValueIsShownAsAPersonReadsIt() {
    let sign = Sign {
      $0.kind = .FEATURE; $0.label = "fire"
    }
    #expect(Sign.KIND.text(in: sign) == Kind.FEATURE.label)
    #expect(Sign.LABEL.text(in: sign) == "fire")
    #expect(Sign.DESCRIPTION.text(in: sign) == nil)
    #expect(Sign.CREATED.text(in: sign) == nil)
    #expect(
      Horse.OTHER_NAMES.text(in: Horse { $0.otherNames = ["halter", "rope"] })
        == ["halter", "rope"].formatted(.list(type: .and))
    )
  }

  @Test func aPasswordIsNeverShown() {
    let secret = Property<String>(
      "password",
      of: Barn.classInfo,
      value: "",
      view: .password
    )
    #expect(secret.text(in: Barn { $0[secret] = "x" }) == nil)
  }

  @Test func aDayIsTheSameDayEverywhere() {
    // noon in Greenwich on 24 December is already the 25th in the far east of
    // the Pacific
    let noon = Date(timeIntervalSince1970: 1_798_113_600)
    #expect(noon.formatted(.day).contains("24"))
  }
}
