/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import Synchronization
import Testing
@testable import Foam

/// The way to a server, which can break, refuse and be slow.
final class Connection: Box {
  private struct State {
    var error: (any Error)?
    var isHeld = false
    /// The names of the calls that reached the server.
    var calls: [String] = []
  }

  private let server: MemoryBox
  private let listens: Bool
  private let state = Mutex(State())

  init(_ server: MemoryBox, listens: Bool = false) {
    (self.server, self.listens) = (server, listens)
  }

  var calls: [String] { state.withLock { $0.calls } }
  func breaks(_ error: (any Error)? = URLError(.notConnectedToInternet)) {
    state.withLock { $0.error = error }
  }

  /// While it is held, the server works a query out, and the answer waits.
  func hold(_ isHeld: Bool) { state.withLock { $0.isHeld = isHeld } }

  func send(_ message: RPCMessage) async throws -> JSON {
    try state.withLock {
      if let error = $0.error { throw error }
      $0.calls.append(message.name)
    }
    let answer = try await server.send(message)
    while message.name == "select_", state.withLock({ $0.isHeld }) {
      try await Task.sleep(for: .milliseconds(1))
    }
    if let error = state.withLock({ $0.error }) { throw error }
    return answer
  }

  func listen(to service: String) -> AsyncThrowingStream<DAOEvent, any Error> {
    listens
      ? server.listen(to: service)
      : AsyncThrowingStream { $0.finish(throwing: ListenUnsupported()) }
  }
}

private func stall(_ id: Int, _ name: String) -> Stall {
  Stall {
    $0[Stall.ID_] = id; $0[Stall.NAME] = name
  }
}

private func names(_ dao: any DAO<Stall>) async throws -> [String] {
  try await dao.select().map { $0[Stall.NAME] }
}

struct CachingDAOTests {
  private let folder = TemporaryFolder()
  private let server = MemoryBox([
    "stallDAO": [stall(1, "Oak"), stall(2, "Elm")]
  ])
  private let connection: Connection
  private let barn: any DAO<Stall>

  init() {
    connection = Connection(server)
    barn = ClientDAO(daoKey: "stallDAO", box: server)
  }

  private func client(_ connection: Connection? = nil) -> any DAO<Stall> {
    ClientDAO(daoKey: "stallDAO", box: connection ?? self.connection)
  }

  /// The DAO of an app that starts, with the file of the last time.
  private func onThePhone(patience: Duration = .seconds(5)) -> CachingDAO<
    Stall
  > {
    CachingDAO(
      src: client(),
      cache: JDAO(filename: "stallDAO", storage: folder.another),
      patience: patience
    )
  }

  @Test func theSourceIsReadOnceAndNotBeforeTheFirstRead() async throws {
    let dao = onThePhone()
    try await dao.refresh()
    try await dao.cmd("PURGE_CMD")
    try await Task.sleep(for: .milliseconds(30))
    #expect(connection.calls.isEmpty)
    async let all = dao.select().count
    async let oak = dao.find(1)?[Stall.NAME]
    async let count = dao.where(EQ(Stall.NAME, "Elm")).count()
    #expect(try await (all, oak, count) == (2, "Oak", 1))
    #expect(connection.calls == ["select_"])
  }

  @Test func theFirstReadWaitsForTheSource() async throws {
    let dao = onThePhone(patience: .zero)
    connection.hold(true)
    async let rows = names(dao)
    #expect(try await until { connection.calls == ["select_"] })
    connection.hold(false)
    #expect(try await rows == ["Oak", "Elm"])
  }

  @Test func withNoCopyAndNoConnectionTheReadSaysSo() async throws {
    let dao = onThePhone()
    connection.breaks()
    await #expect(throws: URLError.self) { try await dao.select() }
    connection.breaks(nil)
    #expect(try await names(dao) == ["Oak", "Elm"])
  }

  @Test func aReadThatIsCancelledDoesNotWait() async throws {
    let dao = onThePhone()
    connection.hold(true)
    let read = Task { try await dao.select() }
    #expect(try await until { connection.calls == ["select_"] })
    read.cancel()
    await #expect(throws: CancellationError.self) { try await read.value }
    connection.hold(false)
    #expect(try await names(dao) == ["Oak", "Elm"], "the filling went on")
    #expect(connection.calls == ["select_"])
  }

  @Test func withNoConnectionTheCopyOfTheLastTimeAnswers() async throws {
    _ = try await onThePhone().select()
    try await barn.put(stall(3, "Yew"))
    connection.breaks()
    let dao = onThePhone()
    #expect(try await names(dao.where(HAS(Stall.NAME))) == ["Oak", "Elm"])
    connection.breaks(nil)
    #expect(
      try await until { try await names(dao) == ["Oak", "Elm", "Yew"] },
      "the next reads try the source again"
    )
  }

  @Test func afterAReadWithNoConnectionTheNextOneDoesNotWait() async throws {
    _ = try await onThePhone().select()
    let dao = onThePhone(patience: .seconds(30))
    connection.breaks()
    _ = try await dao.select()
    connection.breaks(nil)
    connection.hold(true)
    let start = ContinuousClock.now
    #expect(try await names(dao) == ["Oak", "Elm"])
    #expect(start.duration(to: .now) < .seconds(10))
    connection.hold(false)
  }

  /// A connection that is there and does not answer.
  @Test func aReadWaitsAMomentForNewerRowsAndNotForEver() async throws {
    _ = try await onThePhone().select()
    try await barn.put(stall(3, "Yew"))
    #expect(try await names(onThePhone()) == ["Oak", "Elm", "Yew"])
    try await barn.put(stall(4, "Fir"))
    connection.hold(true)
    let dao = onThePhone(patience: .milliseconds(20))
    #expect(try await names(dao) == ["Oak", "Elm", "Yew"])
    connection.hold(false)
    #expect(
      try await until { try await names(dao) == ["Oak", "Elm", "Yew", "Fir"] }
    )
  }

  @Test func aServerThatRefusesIsNotTakenForNoConnection() async throws {
    _ = try await onThePhone().select()
    let refusal = RemoteException(id: "a.AuthorizationException", message: "")
    connection.breaks(refusal)
    let dao = onThePhone()
    await #expect(throws: refusal) { try await dao.select() }
    connection.breaks(
      RemoteException(id: "a.AuthenticationException", message: "")
    )
    #expect(try await names(onThePhone()) == ["Oak", "Elm"], "signed out")
  }

  @Test func aSourceWithNoRowsIsACopyToo() async throws {
    try await barn.removeAll()
    _ = try await onThePhone().select()
    connection.breaks()
    #expect(try await names(onThePhone()) == [])
  }

  @Test func aRefreshReplacesAllRowsInOneStep() async throws {
    let dao = onThePhone()
    _ = try await dao.select()
    try await barn.remove(stall(1, ""))
    try await barn.put(stall(3, "Yew"))
    #expect(try await names(dao) == ["Oak", "Elm"])
    connection.hold(true)
    let refresh = Task { try await dao.refresh() }
    #expect(try await until { connection.calls.count == 2 })
    #expect(try await names(dao) == ["Oak", "Elm"], "until all are there")
    connection.hold(false)
    try await refresh.value
    #expect(try await names(dao) == ["Elm", "Yew"])
    connection.breaks()
    #expect(try await names(onThePhone()) == ["Elm", "Yew"], "in the file too")
    await #expect(throws: URLError.self) { try await dao.refresh() }
    #expect(try await names(dao) == ["Elm", "Yew"], "the copy stays")
  }

  @Test func aWriteGoesToTheSourceFirst() async throws {
    let dao = onThePhone()
    _ = try await dao.select()
    try await dao.put(stall(3, "Yew"))
    try await dao.remove(stall(1, ""))
    #expect(try await names(barn) == ["Elm", "Yew"])
    #expect(try await names(dao) == ["Elm", "Yew"])
    #expect(
      connection.calls == ["select_", "put_", "remove_"],
      "nothing is read"
    )
    connection.breaks()
    await #expect(throws: URLError.self) { try await dao.put(stall(4, "Fir")) }
    await #expect(throws: URLError.self) { try await dao.remove(stall(2, "")) }
    #expect(try await names(dao) == ["Elm", "Yew"])
    #expect(try await names(onThePhone()) == ["Elm", "Yew"], "in the file too")
  }

  /// The source can change what it saves.
  @Test func theCopyGetsTheRowAsTheSourceSavedIt() async throws {
    struct Loud: ProxyDAO {
      var delegate: any DAO<Stall>
      func put(_ object: Stall) async throws -> Stall {
        var object = object
        object[Stall.NAME] = object[Stall.NAME].uppercased()
        return try await delegate.put(object)
      }
    }
    let dao = CachingDAO(src: Loud(delegate: client()))
    _ = try await dao.select()
    #expect(try await dao.put(stall(3, "Yew"))[Stall.NAME] == "YEW")
    #expect(try await dao.find(3)?[Stall.NAME] == "YEW")
  }

  /// The rows that arrive are older than the save.
  @Test func aWriteDuringTheFillingIsNotLost() async throws {
    let dao = onThePhone()
    connection.hold(true)
    async let rows = names(dao)
    #expect(try await until { connection.calls == ["select_"] })
    try await dao.put(stall(1, "Ash"))
    try await dao.remove(stall(2, ""))
    connection.hold(false)
    #expect(try await rows == ["Ash"])
  }

  @Test func aResetDuringTheFillingReadsTheSourceOnceMore() async throws {
    let dao = onThePhone()
    connection.hold(true)
    async let rows = names(dao)
    #expect(try await until { connection.calls == ["select_"] })
    try await barn.put(stall(3, "Yew"))
    try await dao.cmd("PURGE_CMD")
    connection.hold(false)
    #expect(try await rows == ["Oak", "Elm", "Yew"])
    #expect(connection.calls == ["select_", "select_"])
  }

  @Test func removedRowsAreGoneBeforeTheSourceIsReadAgain() async throws {
    let dao = onThePhone(patience: .zero)
    _ = try await dao.select()
    connection.hold(true)
    try await dao.where(EQ(Stall.NAME, "Oak")).removeAll()
    #expect(try await names(dao) == ["Elm"])
    connection.hold(false)
  }

  @Test func aRowThatTheSourceDidNotRemoveComesBack() async throws {
    struct Refusing: ProxyDAO {
      var delegate: any DAO<Stall>
      func removeAll_(
        skip: Int,
        limit: Int,
        order: Order?,
        predicate: Foam.Predicate?
      ) async throws {}
    }
    let dao = CachingDAO(src: Refusing(delegate: client()))
    _ = try await dao.select()
    try await dao.removeAll()
    #expect(try await names(dao) == ["Oak", "Elm"])
  }

  @Test func removeAllRemovesFromBoth() async throws {
    let dao = onThePhone()
    _ = try await dao.select()
    try await dao.where(EQ(Stall.NAME, "Oak")).removeAll()
    #expect(try await names(barn) == ["Elm"])
    #expect(try await names(dao) == ["Elm"])
  }

  @Test func liveReadsTheSourceAndWritesIntoBoth() async throws {
    let dao = onThePhone()
    _ = try await dao.select()
    try await barn.put(stall(1, "Ash"))
    #expect(try await dao.find(1)?[Stall.NAME] == "Oak")
    #expect(try await dao.live.find(1)?[Stall.NAME] == "Ash")
    try await dao.live.put(stall(2, "Yew"))
    #expect(try await names(dao) == ["Oak", "Yew"])
    connection.breaks()
    await #expect(throws: URLError.self) { try await dao.live.find(1) }
  }

  @Test func purgeReadsAgainAndOtherCommandsGoOn() async throws {
    let dao = onThePhone()
    _ = try await dao.select()
    try await barn.put(stall(3, "Yew"))
    #expect(try await dao.cmd("PURGE_CMD") == true)
    #expect(try await names(dao) == ["Oak", "Elm", "Yew"])
    try await dao.cmd("OTHER")
    #expect(connection.calls == ["select_", "select_", "cmd_"])
  }

  @Test func theCopyFollowsASourceThatReportsItsChanges() async throws {
    let dao = CachingDAO(src: client(Connection(server, listens: true)))
    #expect(try await names(dao) == ["Oak", "Elm"])
    try await barn.put(stall(3, "Yew"))
    try await barn.remove(stall(1, ""))
    #expect(try await until { try await names(dao) == ["Elm", "Yew"] })
  }

  @Test func aCopyOfAQueryHasOnlyTheRowsOfTheQuery() async throws {
    let source = client(Connection(server, listens: true))
    let dao = CachingDAO(src: source.where(CONTAINS_IC(Stall.NAME, "o")))
    #expect(try await names(dao) == ["Oak"])
    try await barn.put(stall(3, "Fir"))
    try await barn.put(stall(4, "Olive"))
    #expect(try await until { try await names(dao).contains("Olive") })
    #expect(try await names(dao) == ["Oak", "Olive"])
    try await barn.put(stall(1, "Main"))
    #expect(try await until { try await names(dao) == ["Olive"] })
  }

  @Test func whatNobodyHeardIsReadWhenTheListeningBroke() async throws {
    let connection = Connection(server, listens: true)
    let dao = CachingDAO(src: client(connection))
    #expect(try await names(dao) == ["Oak", "Elm"])
    // the listener is there when it hears a change
    try await barn.put(stall(3, "Yew"))
    #expect(try await until { try await names(dao).count == 3 })
    await server.hangUp(URLError(.networkConnectionLost))
    try await barn.remove(stall(1, ""))
    #expect(try await until { try await names(dao) == ["Elm", "Yew"] })
  }

  @Test(.timeLimit(.minutes(1)))
  func aListenerOfTheCopyHearsWhenItIsFilled() async throws {
    let dao = onThePhone()
    connection.hold(true)
    var events = dao.listen().makeAsyncIterator()
    #expect(try await events.next() == .reset)
    connection.hold(false)
    #expect(try await events.next() == .reset, "with the rows of the source")
    try await dao.put(stall(3, "Yew"))
    #expect(try await events.next() == .put(stall(3, "Yew").json))
  }

  @Test func signingOutDeletesTheCopy() async throws {
    let dao = CachingDAO(
      src: client(),
      cache: JDAO(filename: "stallDAO", storage: folder.storage)
    )
    _ = try await dao.select()
    connection.hold(true)
    let late = Task { try await dao.refresh() }
    #expect(try await until { connection.calls.count == 2 })
    folder.storage.clear()
    connection.hold(false)
    await #expect(throws: (any Error).self) { try await late.value }
    await #expect(throws: (any Error).self) { try await dao.select() }
    #expect(!FileManager.default.fileExists(atPath: folder.url.path))
  }
}

/// A DAO with a change that the server does not have yet. A StoreAndForwardDAO
/// is in this place.
private struct Waiting: ProxyDAO {
  var delegate: any DAO<Stall>
  let changes: [UnsentChange]
  func unsentChanges() async throws -> [UnsentChange] { changes }
}

struct UnsentChangeTests {
  private let server = MemoryBox([
    "stallDAO": [stall(1, "Oak"), stall(2, "Elm"), stall(3, "Fir")]
  ])
  private let before = stall(1, "Oak")
  private var wanted: Stall {
    var row = before
    row[Stall.SIZE] = 9
    return row
  }

  private var edit: UnsentChange {
    .edit(nil, "stallDAO", from: .row(before), to: wanted)!
  }

  private func dao(_ changes: [UnsentChange], listens: Bool = false)
    -> CachingDAO<Stall>
  {
    CachingDAO(
      src: Waiting(
        delegate: ClientDAO(
          daoKey: "stallDAO",
          box: Connection(server, listens: listens)
        ),
        changes: changes
      )
    )
  }

  @Test func aWaitingChangeIsLaidOverTheRowsThatArrive() async throws {
    let changes = [
      edit, UnsentChange.removal(nil, "stallDAO", of: stall(2, "Elm"))!,
      UnsentChange.edit(nil, "stallDAO", from: .new, to: stall(4, "Yew"))!
    ]
    let dao = dao(changes)
    #expect(try await names(dao) == ["Oak", "Fir", "Yew"])
    #expect(try await dao.find(1)?[Stall.SIZE] == 9)
    #expect(try await dao.live.find(1)?[Stall.SIZE] == 4)
  }

  @Test func whatAnotherPersonChangedStays() async throws {
    let client = ClientDAO<Stall>(daoKey: "stallDAO", box: server)
    let dao = dao([edit], listens: true)
    #expect(try await dao.find(1)?[Stall.SIZE] == 9)
    try await client.put(stall(1, "Main"))
    #expect(try await until { try await dao.find(1)?[Stall.NAME] == "Main" })
    #expect(try await dao.find(1)?[Stall.SIZE] == 9, "and the change too")
  }

  @Test func aRowThatIsGoneStaysInSightWithItsChange() {
    #expect(edit.laid(over: nil as Stall?) == wanted)
    var lost = before
    lost.instance_.values["name"] = nil
    #expect(
      UnsentChange.edit(nil, "stallDAO", from: .row(before), to: lost)!.laid(
        over: wanted
      )?[Stall.NAME] == ""
    )
  }
}

struct EasyDAOTests {
  private let folder = TemporaryFolder()
  private let connection = Connection(
    MemoryBox(["stallDAO": [stall(1, "Oak")]])
  )
  private var x: Context { Context(box: connection, storage: folder.another) }

  @Test func withoutSettingsItIsTheDAOOfTheServer() async throws {
    let x = x.with(EasyDAO(of: Stall.self, daoKey: "stallDAO"))
    #expect(x.dao("stallDAO") as any DAO<Stall> is ClientDAO<Stall>)
    #expect(x.models.keys.sorted() == ["stallDAO"])
  }

  @Test func aCachedDAOIsThereWhenTheAppStartsWithNoConnection() async throws {
    let easy = EasyDAO(of: Stall.self, daoKey: "stallDAO", cache: true)
    #expect(try await names(x.with(easy).dao("stallDAO")) == ["Oak"])
    connection.breaks()
    #expect(try await names(x.with(easy).dao("stallDAO")) == ["Oak"])
  }

  /// A rule of the app that goes around the server's DAO is under the cache.
  @Test func theSettingsGoAroundTheDAOThatIsThere() async throws {
    let plain = x
    let x = plain.with(
      "stallDAO",
      OnlyNamedStalls(delegate: plain.dao("stallDAO"))
    ).with(EasyDAO(of: Stall.self, daoKey: "stallDAO", cache: true))
    let dao: any DAO<Stall> = x.dao("stallDAO")
    await #expect(throws: NoName.self) { try await dao.put(stall(2, "")) }
    try await dao.put(stall(2, "Elm"))
    #expect(try await names(dao) == ["Oak", "Elm"])
  }

  @Test func aReadOnlyDAOSendsNoChange() async throws {
    let x = x.with(
      EasyDAO(of: Stall.self, daoKey: "stallDAO", cache: true, readOnly: true)
    )
    for dao: any DAO<Stall> in [x.dao("stallDAO"), x.live.dao("stallDAO")] {
      await #expect(throws: CannotChange.self) {
        try await dao.put(stall(2, "Elm"))
      }
      await #expect(throws: CannotChange.self) {
        try await dao.remove(stall(1, ""))
      }
      await #expect(throws: CannotChange.self) { try await dao.removeAll() }
      #expect(try await dao.cmd("PURGE_CMD") == .null)
      #expect(try await names(dao) == ["Oak"])
    }
    #expect(connection.calls == ["select_", "select_"])
  }

  /// The app opens at the desk, and the first look at the list is in a barn
  /// with no signal.
  @Test func aListThatNobodyOpenedYetIsThereWithNoConnection() async throws {
    let x = x.with(EasyDAO(of: Stall.self, daoKey: "stallDAO", cache: true))
    await x.fillCopies()
    connection.breaks()
    #expect(try await names(x.dao("stallDAO")) == ["Oak"])
    #expect(connection.calls == ["select_"])
  }

  /// When the connection is back.
  @Test func refreshOfTheContextReadsTheCopiesAgain() async throws {
    let x = x.with(EasyDAO(of: Stall.self, daoKey: "stallDAO", cache: true))
    let dao: any DAO<Stall> = x.dao("stallDAO")
    _ = try await dao.select()
    try await ClientDAO(daoKey: "stallDAO", box: connection).put(
      stall(2, "Elm")
    )
    #expect(try await names(dao) == ["Oak"])
    await x.refresh()
    #expect(try await names(dao) == ["Oak", "Elm"])
    connection.breaks()
    await x.refresh()
    #expect(try await names(dao) == ["Oak", "Elm"])
  }
}
