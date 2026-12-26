/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import FarmModel
import Foundation
import Synchronization
import Testing
@testable import Foam

/// A server that answers rows of a junction with foam3's short names.
private struct ShortNames: Box {
  let userId: Int? = 7
  let isDown: Bool
  func send(_ message: RPCMessage) async throws -> JSON {
    if isDown { throw URLError(.notConnectedToInternet) }
    if message.service == "auth" { return ["user": ["id": 7]] }
    let cls: JSON = "com.example.farm.VisitSignJunction"
    return [
      "class": "foam.dao.ArraySink",
      "array": [
        ["class": cls, "s": "v1", "t": "a"],
        ["class": cls, "s": "v1", "t": "b"],
        ["class": cls, "s": "v1", "t": "c"]
      ]
    ]
  }
}

/// A row with a short name for a value that is not its key.
private struct Sign: FObject {
  static let classInfo = ClassInfo(
    id: "com.example.farm.ShortSign",
    label: "Sign",
    instances: ["com.example.farm.ShortSign"]
  )
  static let ID_ = Property("id", of: classInfo, value: "")
  static let TEXT = Property("text", shortName: "x", of: classInfo, value: "")
  static let properties: [any PropertyInfo] = [ID_, TEXT]
  var instance_: Instance
}

@Suite(.timeLimit(.minutes(1)))
struct JunctionCopyTests {
  @Test func eachJunctionOfTheServerIsARowOfTheCopy() async throws {
    let x = Context(
      box: ShortNames(isDown: false),
      storage: FileSystemStorage(
        folder: .temporaryDirectory.appending(path: UUID().uuidString)
      )
    )
    let plain: any DAO<VisitSignJunction> = x.dao("visitSignJunctionDAO")
    #expect(try await plain.select().count == 3, "the client")
    let y = x.with(
      EasyDAO(
        of: VisitSignJunction.self,
        daoKey: "visitSignJunctionDAO",
        cache: true
      )
    )
    #expect(try await y.visitSignJunctionDAO.select().count == 3, "the copy")
  }

  @Test func twoRemovedJunctionsAreTwoChanges() async throws {
    let x = Context(
      box: ShortNames(isDown: true),
      storage: FileSystemStorage(
        folder: .temporaryDirectory.appending(path: UUID().uuidString)
          .appending(path: "foam")
      )
    ).with(
      EasyDAO(
        of: VisitSignJunction.self,
        daoKey: "visitSignJunctionDAO",
        saf: true
      )
    )
    x.sender?.pause = .seconds(1000)
    let rows = try await ClientDAO<VisitSignJunction>(
      daoKey: "visitSignJunctionDAO",
      box: ShortNames(isDown: false)
    ).select()
    try await x.visitSignJunctionDAO.remove(rows[0])
    try await x.visitSignJunctionDAO.remove(rows[1])
    #expect(try await x.waiting().count == 2)
  }

  /// A file of foam3 can have the short names, and only what changed.
  @Test func aJournalWithShortNamesIsRead() async throws {
    let storage = FileSystemStorage(
      folder: .temporaryDirectory.appending(path: UUID().uuidString)
    )
    let cls = VisitSignJunction.classInfo.id
    let lines =
      ["a", "b"].map { #"p({"class":"\#(cls)","s":"v1","t":"\#($0)"})"# }
      + [#"r({"class":"\#(cls)","s":"v1","t":"a"})"#]
    try storage.write(
      Data((lines.joined(separator: "\n") + "\n").utf8),
      to: "links"
    )
    let rows = try await JDAO<VisitSignJunction>(
      filename: "links",
      storage: storage
    ).mdao.select()
    #expect(rows.map(\.key) == ["v1-b"])
  }

  @Test func aLaterLineWithAShortNameChangesTheValue() async throws {
    let storage = FileSystemStorage(
      folder: .temporaryDirectory.appending(path: UUID().uuidString)
    )
    let lines = [#""text":"Old""#, #""x":"New""#].map {
      #"p({"class":"com.example.farm.ShortSign","id":"1",\#($0)})"#
    }
    try storage.write(
      Data((lines.joined(separator: "\n") + "\n").utf8),
      to: "signs"
    )
    let rows = try await JDAO<Sign>(filename: "signs", storage: storage).mdao
      .select()
    #expect(rows.map { $0[Sign.TEXT] } == ["New"])
  }
}
