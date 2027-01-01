/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import Testing
@testable import Foam

/// A server whose connection can be cut, and that can be slow with one read.
private actor Line: Box {
  let rows = MemoryBox()
  private var isCut = false
  private var held: CheckedContinuation<Void, Never>?
  private var holdsNext = false
  func cut() { isCut = true }
  func holdNextAnswer() { holdsNext = true }
  var isHolding: Bool { held != nil }
  func release() { held?.resume(); held = nil }

  func send(_ message: RPCMessage) async throws -> JSON {
    if isCut { throw URLError(.notConnectedToInternet) }
    let answer = try await rows.send(message)
    if holdsNext {
      holdsNext = false
      await withCheckedContinuation { held = $0 }
    }
    return answer
  }
}

struct OfflineAfterSaveTests {
  private let line = Line()
  private let cache = AnswerCache(
    folder: FileManager.default.temporaryDirectory.appending(
      path: "foam \(UUID().uuidString)"
    )
  )
  private var dao: any DAO<Note> {
    ClientDAO(
      daoKey: "noteDAO",
      box: OfflineBox(CachingBox(line, cache: cache), cache: cache)
    )
  }

  private func note(_ text: String) -> Note {
    Note {
      $0.id = "n"; $0.text = text
    }
  }

  @Test func aSavedRowIsNotReadAsItWasBefore() async throws {
    defer { cache.clear() }
    await line.rows.put("noteDAO", note("old").json)
    _ = try await dao.find("n")
    try await dao.put(note("new"))
    await line.cut()
    #expect(try await dao.find("n")?.text == "new")
  }

  @Test func aRemovedRowIsNotReadAgain() async throws {
    defer { cache.clear() }
    await line.rows.put("noteDAO", note("old").json)
    _ = try await dao.find("n")
    try await dao.remove(note("old"))
    await line.cut()
    #expect(try await dao.find("n") == nil)
  }

  @Test func aReadThatWasSentBeforeTheSaveDoesNotCoverIt() async throws {
    defer { cache.clear() }
    await line.rows.put("noteDAO", note("old").json)
    await line.holdNextAnswer()
    let slow = Task { try await dao.find("n") }
    while !(await line.isHolding) { await Task.yield() }
    try await dao.put(note("new"))
    await line.release()
    _ = try await slow.value
    await line.cut()
    #expect(try await dao.find("n")?.text == "new")
  }

  @Test func afterARemoveAllNoRowOfTheDAOIsKept() async throws {
    defer { cache.clear() }
    let other = ClientDAO<Note>(
      daoKey: "otherDAO",
      box: OfflineBox(CachingBox(line, cache: cache), cache: cache)
    )
    for daoKey in ["noteDAO", "otherDAO"] {
      await line.rows.put(daoKey, note("old").json)
    }
    _ = try await (dao.find("n"), other.find("n"))
    await line.holdNextAnswer()
    let slow = Task { try await dao.find("n") }
    while !(await line.isHolding) { await Task.yield() }
    try await dao.removeAll()
    await line.release()
    _ = try await slow.value
    await line.cut()
    await #expect(throws: URLError.self) { try await dao.find("n") }
    #expect(try await other.find("n")?.text == "old")
  }

  @Test func theBoxesPassTheListeningOn() async throws {
    let box = OfflineBox(CachingBox(MemoryBox(), cache: cache), cache: cache)
    var events = box.listen(to: "noteDAO").makeAsyncIterator()
    #expect(try await events.next() == .reset)
  }

  /// A screen asks for a row by its key, a text, also where the id is a number.
  @Test func aRowWithANumberIsTheSameRowAskedByItsKey() async throws {
    defer { cache.clear() }
    let horses = ClientDAO<Horse>(
      daoKey: "horseDAO",
      box: OfflineBox(CachingBox(line, cache: cache), cache: cache)
    )
    await line.rows.put("horseDAO", ["id": 4, "name": "old"])
    _ = try await horses.find("4")
    try await horses.put(
      Horse {
        $0[Horse.ID_] = 4; $0[Horse.NAME] = "new"
      }
    )
    await line.cut()
    #expect(try await horses.find("4")?[Horse.NAME] == "new")
  }
}

private struct Horse: FObject {
  static let classInfo = ClassInfo(
    id: "test.Horse",
    label: "Horse",
    instances: ["test.Horse"]
  )
  static let ID_ = Property<Int>("id", of: classInfo, value: 0)
  static let NAME = Property<String>("name", of: classInfo, value: "")
  static let properties: [any PropertyInfo] = [ID_, NAME]
  var instance_: Instance
}
