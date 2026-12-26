/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Testing
@testable import Foam

/// A menu's predicate is JSON that a person wrote on the server, so MemoryBox
/// gets it in other shapes than the queries of this package.
struct MenuPredicateTests {
  private let tagged: JSON = [
    "class": "foam.mlang.predicate.In",
    "arg1": ["class": "foam.mlang.Constant", "value": "knowledge"],
    "arg2": [
      "class": "__Property__", "forClass_": "test.Flow", "name": "keywords"
    ]
  ]

  private func ids(_ predicate: JSON) async throws -> [String] {
    let box = MemoryBox()
    await box.put("flowDAO", ["id": "a", "keywords": ["knowledge", "x"]])
    await box.put("flowDAO", ["id": "b", "keywords": ["x"]])
    await box.put("flowDAO", ["id": "c"])
    let answer = try await box.send(
      RPCMessage(
        service: "flowDAO",
        name: "select_",
        args: [
          ["class": "foam.dao.ArraySink"], 0, 100, .null, predicate
        ],
        isRead: true
      )
    )
    return ([JSON](json: answer["array"]) ?? []).map { $0["id"].text }
  }

  @Test func theValueMayBeFirstAndThePropertySecond() async throws {
    #expect(try await ids(tagged) == ["a"])
  }

  @Test func aPredicateThatCannotBeReadGivesNoRows() async {
    let unknown: JSON = ["class": "foam.mlang.predicate.RegExp"]
    let negated: JSON = ["class": "foam.mlang.predicate.Not", "arg1": unknown]
    let odd: JSON = [
      "class": "foam.mlang.predicate.Eq",
      "arg1": ["class": "foam.mlang.Dot"], "arg2": "x"
    ]
    for predicate in [unknown, negated, odd, "keywords"] {
      await #expect(throws: RemoteException.self) {
        _ = try await ids(predicate)
      }
    }
  }
}
