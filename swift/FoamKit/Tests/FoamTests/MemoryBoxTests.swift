/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import Testing
@testable import Foam

struct MemoryBoxTests {
  private let day = { (n: Double) in Date(timeIntervalSince1970: n * 86400) }

  private func notes() -> any DAO<Note> {
    let rows = [
      Note {
        $0.id = "1"; $0.text = "Check the Lead Ropes"; $0.written = day(3);
        $0.mood = .CROSS
      },
      Note {
        $0.id = "2"; $0.text = "feed at 8"; $0.written = day(1)
      },
      Note {
        $0.id = "10"; $0.text = "Lock the barn"; $0.written = day(2)
      }
    ]
    return ClientDAO(daoKey: "noteDAO", box: MemoryBox(["noteDAO": rows]))
  }

  @Test func aPersonHasEveryPermission() async throws {
    let x = Context(box: MemoryBox())
    #expect(try await x.check("note.create"))
    await #expect(throws: RemoteException.self) {
      _ = try await x.box.send(
        RPCMessage(service: "auth", name: "login", args: [], isRead: false)
      )
    }
  }

  @Test func aRowIsFoundChangedAndRemoved() async throws {
    let dao = notes()
    var note = try #require(try await dao.find("2"))
    note.text = "feed at 9"
    try await dao.put(note)
    #expect(try await dao.find("2")?.text == "feed at 9")
    try await dao.remove(note)
    #expect(try await dao.find("2") == nil)
    #expect(try await dao.count() == 2)
  }

  @Test func aQueryGivesTheRowsThatMatch() async throws {
    let dao = notes()
    let ids = { (predicate: Foam.Predicate) in
      try await dao.where(predicate).select().map(\.id)
    }
    #expect(try await ids(EQ(Note.MOOD, .CROSS)) == ["1"])
    #expect(try await ids(NEQ(Note.MOOD, .CROSS)) == ["10", "2"])
    #expect(try await ids(IN(Note.ID_, ["2", "10", "77"])) == ["10", "2"])
    #expect(try await ids(CONTAINS_IC(Note.TEXT, "lead rope")) == ["1"])
    #expect(
      try await ids(OR(EQ(Note.ID_, "1"), EQ(Note.ID_, "2"))) == ["1", "2"]
    )
    #expect(
      try await ids(AND(NOT(EQ(Note.ID_, "1")), CONTAINS_IC(Note.TEXT, "lock")))
        == ["10"]
    )
    #expect(try await ids(EQ(Note.WRITTEN, day(2))) == ["10"])
  }

  @Test func aQueryComparesDatesNumbersAndTexts() async throws {
    let ids = { (predicate: Foam.Predicate) in
      try await notes().where(predicate).select().map(\.id)
    }
    #expect(try await ids(GT(Note.WRITTEN, day(2))) == ["1"])
    #expect(try await ids(GTE(Note.WRITTEN, day(2))) == ["1", "10"])
    #expect(try await ids(LT(Note.WRITTEN, day(2))) == ["2"])
    #expect(try await ids(LTE(Note.WRITTEN, day(2))) == ["10", "2"])
    #expect(
      try await ids(AND(GTE(Note.WRITTEN, day(1)), LT(Note.WRITTEN, day(3))))
        == ["10", "2"]
    )
    #expect(
      try await ids(GT(Note.TEXT, "Lock the barn")) == ["2"],
      "capitals come first, as in Java"
    )
  }

  @Test func aDateThatIsNotSetIsBeforeEachOther() async throws {
    let dao = ClientDAO<Note>(
      daoKey: "noteDAO",
      box: MemoryBox(["noteDAO": [Note { $0.id = "1" }]])
    )
    #expect(try await dao.where(LT(Note.WRITTEN, day(1))).count() == 1)
    #expect(try await dao.where(GT(Note.WRITTEN, day(1))).count() == 0)
  }

  @Test func rowsAreSortedAndCut() async throws {
    let dao = notes()
    #expect(
      try await dao.orderBy(Note.WRITTEN).select().map(\.id) == ["2", "10", "1"]
    )
    #expect(
      try await dao.orderBy(DESC(Note.TEXT)).select().map(\.id) == [
        "2", "10", "1"
      ],
      "capitals come first, as on the server"
    )
    #expect(
      try await dao.orderBy(Note.WRITTEN).skip(1).limit(1).select().map(\.id)
        == ["10"]
    )
  }

  @Test func rowsAreCountedInGroups() async throws {
    let dao = notes()
    #expect(
      try await dao.select(GroupBy(Note.MOOD, Count())).groups.mapValues(
        \.value
      )
        == ["CROSS": 1, "CALM": 2]
    )
  }
}

struct AxiomTests {
  private let info = Note.classInfo

  @Test func visibilityWinsAndReadingNeverChanges() {
    #expect(Visibility()(.VIEW, Note()) == .RO)
    #expect(Visibility()(.EDIT, Note()) == .RW)
    #expect(Visibility(.RW)(.VIEW, Note()) == .RO)
    #expect(Visibility(.HIDDEN)(.VIEW, Note()) == .HIDDEN)
    #expect(
      Visibility(create: .HIDDEN, update: .RO)(.CREATE, Note()) == .HIDDEN
    )
  }

  @Test func aValueThatIsNotRightHasAReason() {
    let text = Property<String>(
      "text",
      of: info,
      value: "",
      isRequired: true,
      limits: Limits(min: 2, max: 4)
    )
    let problem = { (value: String) in
      text.problem(in: Note { $0[text] = value })
    }
    #expect(text.problem(in: Note()) == .required)
    #expect(problem("a") == .tooShort(least: 2))
    #expect(problem("abc") == nil)
    #expect(problem("abcde") == .tooLong(most: 4))
    // the server counts a letter outside the usual ones as two, as Java does
    #expect(problem("🐴🐴🐴") == .tooLong(most: 4))

    let count = Property<Int>(
      "count",
      of: info,
      value: 0,
      limits: Limits(min: 1, max: 9)
    )
    #expect(count.problem(in: Note()) == .tooSmall(least: 1))
    #expect(count.problem(in: Note { $0[count] = 10 }) == .tooLarge(most: 9))

    let email = Property<String>("email", of: info, value: "", view: .email)
    #expect(email.problem(in: Note()) == nil)
    #expect(email.problem(in: Note { $0[email] = "ana" }) == .notAnEmail)
    #expect(email.problem(in: Note { $0[email] = "ana@example.com" }) == nil)
  }

  @Test func aPermissionIsNamedAsInFoam3() {
    #expect(info.permission("create") == "note.create")
    #expect(info.permission("update", id: "7") == "note.update.7")
  }
}
