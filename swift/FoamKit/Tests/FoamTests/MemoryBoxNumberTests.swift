/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Testing
@testable import Foam

/// A row with no id gets one, as from foam3's SequenceNumberDAO.
struct MemoryBoxNumberTests {
  private func put(_ row: JSON, in box: MemoryBox) async throws -> JSON {
    try await box.send(
      RPCMessage(service: "horseDAO", name: "put_", args: [row], isRead: false)
    )
  }

  @Test func eachNewRowGetsTheNextNumber() async throws {
    let box = MemoryBox()
    let first = try await put(["name": "Bo"], in: box)
    let second = try await put(["id": 0, "name": "Di"], in: box)
    #expect(first["id"] == 1 && second["id"] == 2)
    #expect(await box.count("horseDAO") == 2)
    await box.remove("horseDAO", "2")
    #expect(
      try await put(["name": "Ed"], in: box)["id"] == 3,
      "a number is not given twice"
    )
  }

  @Test func theNumberFollowsTheHighestOne() async throws {
    let box = MemoryBox()
    await box.put("horseDAO", ["id": 7, "name": "Al"])
    #expect(try await put(["name": "Bo"], in: box)["id"] == 8)
  }

  @Test func aDAOWithTextIdsGetsATextAndAJunctionNone() async throws {
    let box = MemoryBox()
    await box.put("horseDAO", ["id": "al"])
    let new = try await put(["name": "Bo"], in: box)
    #expect(!(String(json: new["id"]) ?? "").isEmpty)
    let link = try await put(["sourceId": "a", "targetId": "b"], in: box)
    #expect(link["id"].isNull)
    #expect(await box.count("horseDAO") == 3)
  }
}
