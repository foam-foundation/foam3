/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import Testing
@testable import Foam

/// A folder for one test, which is deleted after it.
final class TemporaryFolder: Sendable {
  let url = URL.temporaryDirectory.appending(path: UUID().uuidString)
  let storage: FileSystemStorage

  init() { storage = FileSystemStorage(folder: url) }
  deinit { try? FileManager.default.removeItem(at: url) }

  /// The storage of the app when it starts again.
  var another: FileSystemStorage { FileSystemStorage(folder: url) }

  func text(_ name: String) throws -> String {
    try String(contentsOf: url.appending(path: name), encoding: .utf8)
  }

  func write(_ text: String, to name: String) throws {
    try FileManager.default.createDirectory(
      at: url,
      withIntermediateDirectories: true
    )
    try Data(text.utf8).write(to: url.appending(path: name))
  }

  func lines(_ name: String) throws -> [Substring] {
    try text(name).split(separator: "\n")
  }
}

struct JDAOTests {
  private let folder = TemporaryFolder()

  private func stalls(_ storage: FileSystemStorage? = nil) -> JDAO<Stall> {
    JDAO(filename: "stallDAO", storage: storage ?? folder.another)
  }

  private func names(_ dao: JDAO<Stall>) async throws -> [String] {
    try await dao.select().map { $0[Stall.NAME] }
  }

  @Test func eachChangeIsOneLineAsInFoam3() async throws {
    let dao = stalls()
    var oak = Stall {
      $0[Stall.ID_] = 1; $0[Stall.NAME] = "Oak"; $0[Stall.SIZE] = 9
    }
    try await dao.put(oak)
    oak[Stall.NAME] = "Elm"
    oak.instance_.values["size"] = nil
    try await dao.put(oak)
    try await dao.remove(oak)
    try await dao.remove(oak)
    #expect(
      try folder.lines("stallDAO") == [
        #"p({"class":"test.Stall","id":1,"name":"Oak","size":9})"#,
        #"p({"class":"test.Stall","id":1,"name":"Elm","size":null})"#,
        #"r({"class":"test.Stall","id":1})"#
      ]
    )
  }

  @Test func theRowsAreThereWhenTheAppStartsAgain() async throws {
    let dao = stalls()
    for row in threeStalls { try await dao.put(row) }
    var oak = try #require(try await dao.find(1))
    oak[Stall.NAME] = "Yew"
    oak.instance_.values["size"] = nil
    try await dao.put(oak)
    try await dao.remove(threeStalls[1])
    let again = stalls()
    #expect(try await again.select() == [oak, threeStalls[2]])
    #expect(try await again.find(1)?[Stall.SIZE] == 4, "the default is back")
  }

  @Test func aJournalOfFoam3IsRead() async throws {
    try folder.write(
      """
      // the first stalls
      v({"class":"foam.core.app.AppConfig"})
      c({"class":"test.Stall","id":1,"name":"Oak"})
      p({"class":"test.Stall","id":2,"name":"Elm"})
      p({"class":"test.Stall","id":1,"size":7})
      r({"class":"test.Stall","id":2})

      """,
      to: "stallDAO"
    )
    let rows = try await stalls().select()
    #expect(rows.map { $0[Stall.NAME] } == ["Oak"] && rows[0][Stall.SIZE] == 7)
  }

  @Test(arguments: ["\np({\"class\":\"test.St", "\np({\"id\":2", "\nr(", "\nx"])
  func aBrokenLastLineLosesNoOtherRow(_ end: String) async throws {
    try folder.write(
      #"p({"class":"test.Stall","id":1,"name":"Oak"})"# + end,
      to: "stallDAO"
    )
    let dao = stalls()
    #expect(try await names(dao) == ["Oak"])
    try await dao.put(threeStalls[1])
    #expect(try await names(stalls()) == ["Oak", "elm"], "both are there")
    #expect(try folder.lines("stallDAO").count == 2, "the broken line is gone")
  }

  /// The app ended after the line and before its end.
  @Test func aLineWithNoEndIsNotJoinedWithTheNextOne() async throws {
    try folder.write(
      #"p({"class":"test.Stall","id":1,"name":"Oak"})"#,
      to: "stallDAO"
    )
    try await stalls().put(threeStalls[1])
    #expect(try await names(stalls()) == ["Oak", "elm"])
  }

  @Test func theFileDoesNotGrowForEver() async throws {
    let dao = stalls()
    for size in 1...500 {
      try await dao.put(
        Stall {
          $0[Stall.ID_] = 1; $0[Stall.SIZE] = size
        }
      )
    }
    #expect(try folder.lines("stallDAO").count <= 103)
    #expect(try await stalls().find(1)?[Stall.SIZE] == 500)
  }

  /// While the phone is locked, a file cannot be read. That is not the same as
  /// no file: the next change would overwrite all rows.
  @Test func aFileThatCannotBeReadIsNotTakenForAnEmptyOne() async throws {
    try await stalls().put(threeStalls[0])
    let dao = stalls(), path = folder.url.appending(path: "stallDAO").path
    try FileManager.default.setAttributes(
      [.posixPermissions: 0],
      ofItemAtPath: path
    )
    await #expect(throws: (any Error).self) { try await dao.select() }
    await #expect(throws: (any Error).self) {
      try await dao.put(threeStalls[1])
    }
    try FileManager.default.setAttributes(
      [.posixPermissions: 0o600],
      ofItemAtPath: path
    )
    #expect(try await names(dao) == ["Oak"], "the next call tries again")
  }

  @Test func aChangeThatCannotBeWrittenHasNotHappened() async throws {
    let dao = stalls()
    try await dao.put(threeStalls[0])
    let manager = FileManager.default
    try manager.removeItem(at: folder.url)
    try Data().write(to: folder.url)  // a file where the folder has to be
    await #expect(throws: (any Error).self) {
      try await dao.put(threeStalls[1])
    }
    await #expect(throws: (any Error).self) {
      try await dao.remove(threeStalls[0])
    }
    #expect(try await names(dao) == ["Oak"])
    try manager.removeItem(at: folder.url)
    try await dao.put(threeStalls[2])
    #expect(try await names(stalls()) == ["Oak", "Fir"], "all is written again")
  }

  @Test func signingOutDeletesTheRowsForGood() async throws {
    let dao = stalls(folder.storage)
    let cache = AnswerCache(storage: folder.storage)
    let read = RPCMessage(service: "a", name: "b", args: [], isRead: true)
    try await dao.put(threeStalls[0])
    cache.keep("secret", to: read)
    folder.storage.clear()
    #expect(!FileManager.default.fileExists(atPath: folder.url.path))
    await #expect(throws: (any Error).self) { try await dao.select() }
    await #expect(throws: (any Error).self) {
      try await dao.put(threeStalls[1])
    }
    cache.keep("late", to: read)
    #expect(cache.answer(to: read) == nil)
    #expect(!FileManager.default.fileExists(atPath: folder.url.path))
    #expect(try await names(stalls()) == [], "the next person has a new folder")
  }

  @Test func theFilesAreInNoBackup() async throws {
    let dao = stalls()
    try await dao.put(threeStalls[0])
    let values = try folder.url.appending(path: "stallDAO").resourceValues(
      forKeys: [.isExcludedFromBackupKey]
    )
    #expect(values.isExcludedFromBackup == true)
  }

  /// An answer that nobody read for months is dropped, and a journal never.
  @Test func droppingOldAnswersLeavesTheJournals() async throws {
    let cache = AnswerCache(storage: folder.storage)
    let read = RPCMessage(service: "a", name: "b", args: [], isRead: true)
    cache.keep(1, to: read)
    try await stalls().put(threeStalls[0])
    cache.drop(before: .distantFuture)
    #expect(cache.answer(to: read) == nil)
    #expect(try await names(stalls()) == ["Oak"])
  }
}
