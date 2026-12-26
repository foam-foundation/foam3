/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import Testing
@testable import Foam

/// A row of a small model, as the generator writes one.
struct Note: FObject, Identifiable {
  static let classInfo = ClassInfo(
    id: "test.Note",
    label: "Note",
    instances: ["test.Note", "test.Reply"]
  )
  static let ID_ = Property<String>("id", of: classInfo, value: "")
  static let TEXT = Property<String>(
    "text",
    shortName: "t",
    of: classInfo,
    value: "none"
  )
  static let WRITTEN = Property<Date?>("written", of: classInfo, value: nil)
  static let MOOD = Property<Mood>("mood", of: classInfo, value: .CALM)
  static let properties: [any PropertyInfo] = [ID_, TEXT, WRITTEN, MOOD]
  var instance_: Instance
  var id: String {
    get { self[Self.ID_] }
    set { self[Self.ID_] = newValue }
  }

  var text: String {
    get { self[Self.TEXT] }
    set { self[Self.TEXT] = newValue }
  }

  var written: Date? {
    get { self[Self.WRITTEN] }
    set { self[Self.WRITTEN] = newValue }
  }

  var mood: Mood {
    get { self[Self.MOOD] }
    set { self[Self.MOOD] = newValue }
  }
}

struct Reply: FObject {
  static let classInfo = ClassInfo(
    id: "test.Reply",
    label: "Reply",
    instances: ["test.Reply"]
  )
  static let TO = Property<String>("to", of: classInfo, value: "")
  static let properties: [any PropertyInfo] = [TO]
  var instance_: Instance
}

enum Mood: Int, FoamEnum {
  static let id = "test.Mood"
  case CALM, CROSS
  var label: String { "" }
}

/// Gives the answers that a test sets, and records the calls.
actor Server: Box {
  private var answers: [Result<JSON, any Error>]
  private(set) var asked: [RPCMessage] = []

  init(_ answers: Result<JSON, any Error>...) { self.answers = answers }

  func send(_ message: RPCMessage) async throws -> JSON {
    asked.append(message)
    return try answers.removeFirst().get()
  }
}

struct FObjectTests {
  @Test func aValueThatIsNotSetReadsAsTheDefault() {
    let note = Note()
    #expect(note.text == "none")
    #expect(note.written == nil)
    #expect(note.json == ["class": "test.Note"])
  }

  @Test func valuesTravelBothWays() throws {
    let note = Note {
      $0.text = "Why?";
      $0.written = Date(timeIntervalSince1970: 1_798_132_388.102);
      $0.mood = .CROSS
    }
    #expect(
      note.json == [
        "class": "test.Note", "text": "Why?", "written": 1_798_132_388_102,
        "mood": "1"
      ]
    )
    #expect(try #require(Note(json: JSON(parsing: note.json.data))) == note)
  }

  @Test func aFieldAndASubclassThatTheAppDoesNotKnowGoBackAsTheyCame() throws {
    var note = try #require(
      Note(json: ["class": "test.NewerNote", "text": "a", "color": ["red", 1]])
    )
    note.text = "b"
    #expect(
      note.json == ["class": "test.NewerNote", "text": "b", "color": ["red", 1]]
    )
  }

  @Test func aValueUnderItsShortNameIsTheSameValue() throws {
    var note = try #require(
      Note(json: ["class": "test.Note", "id": "1", "t": "Why?"])
    )
    #expect(note.text == "Why?")
    note.text = "Who?"
    #expect(note.json == ["class": "test.Note", "id": "1", "text": "Who?"])
  }

  @Test func aRowIsReadAsItsSubclassOnlyWhenItIsOne() throws {
    let row = try #require(Note(json: ["class": "test.Reply", "to": "Ana"]))
    #expect(row.as(Reply.self)?[Reply.TO] == "Ana")
    #expect(Note().as(Reply.self) == nil)
  }

  @Test func aValueFromANewerServerIsUnknownAndNotTheDefault() throws {
    let row = try #require(Note(json: ["mood": "7", "text": .null]))
    #expect(Note.MOOD.isUnknown(in: row) && row.mood == .CALM)
    #expect(
      !Note.TEXT.isUnknown(in: row) && row.text == Note.TEXT.value,
      "null is the default, as on the web"
    )
    #expect(row.json["mood"] == "7", "and it stays in the row")
  }

  @Test func numbersAndBooleansKeepTheirKind() throws {
    let json = try JSON(
      parsing: Data(
        #"{"a":1,"b":true,"c":1.5,"d":0,"e":false,"f":null,"g":9223372036854775807}"#
          .utf8
      )
    )
    #expect(
      json == [
        "a": 1, "b": true, "c": .double(1.5), "d": 0, "e": false, "f": .null,
        "g": .int(.max)
      ]
    )
  }
}

struct DAOTests {
  @Test func aQueryIsBuiltUpAndSentOnce() async throws {
    let server = Server(
      .success([
        "class": "foam.dao.ArraySink",
        "array": [["class": "test.Note", "id": "n1"]]
      ])
    )
    let notes = ClientDAO<Note>(daoKey: "noteDAO", box: server)
    let found = try await notes.where(EQ(Note.TEXT, "a")).where(
      IN(Note.ID_, ["n1", "n2"])
    ).orderBy(DESC(Note.WRITTEN)).limit(3).select()
    #expect(found.map(\.id) == ["n1"])
    let asked = try #require(await server.asked.first)
    #expect(asked.name == "select_" && asked.isRead)
    #expect(asked.args[2] == 3)
    #expect(
      asked.args[3] == [
        "class": "foam.mlang.order.Desc", "arg1": Note.WRITTEN.json
      ]
    )
    #expect(asked.args[4]["class"] == "foam.mlang.predicate.And")
  }

  @Test func anEmptyAnswerIsAnEmptyList() async throws {
    let server = Server(
      .success(["class": "foam.dao.ArraySink"]),
      .success(["groups": ["a": ["v": 2], "b": ["v": 1]]]),
      .success(.null)
    )
    let notes = ClientDAO<Note>(daoKey: "noteDAO", box: server)
    #expect(try await notes.select().isEmpty)
    #expect(
      try await notes.select(GroupBy(Note.TEXT, Count())).groups.mapValues(
        \.value
      )
        == ["a": 2, "b": 1]
    )
    #expect(try await notes.find("gone") == nil)
  }
}

struct BoxTests {
  let read = RPCMessage(
    service: "noteDAO",
    name: "find_",
    args: ["n1"],
    isRead: true
  )
  let write = RPCMessage(
    service: "noteDAO",
    name: "put_",
    args: ["n1"],
    isRead: false
  )
  let cache = AnswerCache(
    folder: FileManager.default.temporaryDirectory.appending(
      path: "foam \(UUID().uuidString)"
    )
  )

  @Test func aReadIsSentAgainWhenTheConnectionBreaksAndAWriteIsNot()
    async throws
  {
    let server = Server(
      .failure(URLError(.networkConnectionLost)),
      .success("ok"),
      .failure(URLError(.networkConnectionLost))
    )
    let box = RetryBox(server, pause: .zero)
    #expect(try await box.send(read) == "ok")
    await #expect(throws: URLError.self) { try await box.send(write) }
    #expect(await server.asked == [read, read, write])
  }

  @Test func theLastAnswerIsGivenWithNoConnection() async throws {
    defer { cache.clear() }
    let offline = URLError(.notConnectedToInternet)
    let live = CachingBox(
      Server(
        .success("fresh"),
        .failure(offline),
        .failure(offline),
        .failure(offline)
      ),
      cache: cache
    )
    let box = OfflineBox(live, cache: cache)
    #expect(try await box.send(read) == "fresh")
    #expect(try await box.send(read) == "fresh")
    #expect(try await CacheOnlyBox(cache: cache).send(read) == "fresh")
    await #expect(throws: URLError.self) { try await box.send(write) }
    await #expect(
      throws: URLError.self,
      "what syncs must know that it did not reach the server"
    ) { try await live.send(read) }
  }

  @Test
  func whatIsCachedCanBeReadAfterTheSessionEndedButNoOtherRefusalIsHidden()
    async throws
  {
    defer { cache.clear() }
    let ended = RemoteException(
      id: "foam.core.auth.AuthenticationException",
      message: "Sign in"
    )
    let refused = RemoteException(
      id: "foam.core.auth.AuthorizationException",
      message: "Not yours"
    )
    let box = OfflineBox(
      CachingBox(
        Server(
          .success("fresh"),
          .failure(ended),
          .failure(ended),
          .failure(refused)
        ),
        cache: cache
      ),
      cache: cache
    )
    _ = try await box.send(read)
    #expect(try await box.send(read) == "fresh")
    await #expect(throws: ended) { try await box.send(write) }
    await #expect(throws: refused) { try await box.send(read) }
  }

  /// foam3 gives a session that it does not know to its anonymous user, and
  /// from then on it answers "you may not".
  @Test func aRefusalOfASessionThatIsNoLongerOursMeansSignIn() async throws {
    let refused = RemoteException(
      id: "foam.core.auth.AuthorizationException",
      message: ""
    )
    let anonymous: JSON = ["user": ["id": 43]], me: JSON = ["user": ["id": 7]]
    await confirmation(expectedCount: 1) { expired in
      func box(_ server: Server) -> SessionClientBox {
        SessionClientBox(
          server,
          sessionId: "s",
          userId: 7,
          onExpired: { expired() }
        )
      }
      await #expect {
        try await box(Server(.failure(refused), .success(anonymous))).send(
          write
        )
      } throws: { ($0 as? RemoteException)?.name == "AuthenticationException" }
      await #expect(throws: refused, "it is me, and I may not") {
        try await box(Server(.failure(refused), .success(me))).send(write)
      }
      await #expect(throws: refused, "nobody knows whose it is") {
        try await box(Server(.failure(refused), .failure(URLError(.timedOut))))
          .send(write)
      }
    }
  }

  @Test func aWriteIsNeverCached() async throws {
    defer { cache.clear() }
    _ = try await CachingBox(Server(.success("done")), cache: cache).send(write)
    #expect(cache.answer(to: write) == nil)
  }

  @Test func anEvictedAnswerIsGivenOnceMoreAndIsGone() async throws {
    defer { cache.clear() }
    cache.keep("a", to: read)
    #expect(try await EvictingBox(cache: cache).send(read) == "a")
    #expect(cache.answer(to: read) == nil)
  }

  @Test func oldAnswersAreDroppedAndNewOnesStay() throws {
    defer { cache.clear() }
    cache.keep("a", to: read)
    cache.drop(before: .now.addingTimeInterval(-60))
    #expect(cache.answer(to: read) == "a")
    cache.drop(before: .now.addingTimeInterval(60))
    #expect(cache.answer(to: read) == nil)
  }

  @Test func nothingIsCachedForAPersonWhoSignedOut() throws {
    cache.keep("a", to: read)
    cache.clear()
    cache.keep("late", to: read)
    #expect(cache.answer(to: read) == nil)
    // the next person has a cache of their own in the same place
    let next = AnswerCache(folder: cache.storage.folder)
    defer { next.clear() }
    next.keep("b", to: read)
    #expect(next.answer(to: read) == "b")
  }

  @Test func theMessageOfARefusalIsFound() {
    #expect(
      RemoteException([
        "id": "java.lang.IllegalStateException",
        "message": "Not the newest row."
      ]).message == "Not the newest row."
    )
    #expect(
      RemoteException([
        "id": "foam.core.auth.InvalidPasswordException",
        "exception": ["class": "x", "message": "Wrong"]
      ]).message == "Wrong"
    )
    #expect(
      RemoteException(["id": "foam.core.auth.InvalidPasswordException"]).name
        == "InvalidPasswordException"
    )
  }

  /// foam3 on the server drops an object whose first key is not its class.
  @Test func theClassIsWrittenFirst() throws {
    let json: JSON = [
      "args": [["agreed": true, "class": "a.B"]],
      "class": "foam.box.RPCMessage", "Z": .double(1.5)
    ]
    #expect(
      String(decoding: json.data, as: UTF8.self)
        == #"{"class":"foam.box.RPCMessage","Z":1.5,"args":[{"class":"a.B","agreed":true}]}"#
    )
  }

  @Test func textIsWrittenSoThatItReadsBackTheSame() throws {
    let text: JSON = .string(
      "a \"quote\" \\ / tab\t line\nnul\u{0} 𝔸 é \u{2028}"
    )
    #expect(try JSON(parsing: text.data) == text)
  }
}
