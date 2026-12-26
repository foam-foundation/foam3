/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import FarmModel
import Foam
import Testing
@testable import FoamUI

private struct TooWide: Error {}

/// The rule of an app: no gate is wider than 5, and "Hidden" is in no list.
private struct FarmGates: ProxyDAO {
  var delegate: any DAO<Gate>

  func put(_ gate: Gate) async throws -> Gate {
    guard gate.name != "Wide" else { throw TooWide() }
    return try await delegate.put(gate)
  }

  func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Foam.Predicate?
  ) async throws -> S where S.Of == Gate {
    try await delegate.where(NEQ(Gate.NAME, "Hidden")).select_(
      sink,
      skip: skip,
      limit: limit,
      order: order,
      predicate: predicate
    )
  }
}

/// A server that does not report its changes.
private struct QuietBox: Box {
  let server: any Box
  func send(_ message: RPCMessage) async throws -> JSON {
    try await server.send(message)
  }
}

/// A DAO that the app puts under a daoKey is the one that every screen uses.
struct PlacedDAOTests {
  private let barn = Barn {
    $0.id = "north"; $0.name = "North"
  }

  private let x: Context

  init() {
    let plain = Context(
      box: MemoryBox([
        "barnDAO": [barn],
        "gateDAO": [("a", "Main"), ("b", "Hidden")].map { row in
          Gate {
            ($0.id, $0.name) = row; $0.barnId = "north"
          }
        }
      ]),
      models: Context.served
    )
    x = plain.with("gateDAO", FarmGates(delegate: plain.gateDAO))
  }

  @Test func theGeneratedNameGivesIt() async throws {
    #expect(try await x.gateDAO.select().map(\.name) == ["Main"])
  }

  @Test func aListAndARelationshipReadIt() async throws {
    let list = DAOList<Gate>(x.dao("gateDAO"))
    list.query.text = "i"
    await list.load()
    #expect(list.rows.map(\.object.name) == ["Main"])
    let gates = try #require(Barn.relationships.first)
    let related = DAOList<Gate>(
      x.dao(gates.daoKey),
      among: { [x, barn] in try await gates.of(barn).predicate(x) }
    )
    await related.load()
    #expect(related.rows.map(\.object.name) == ["Main"])
  }

  @Test func aReferenceReadsIt() async {
    let names = ReferenceNames(x: x)
    let shown = ReferenceNames.Target(daoKey: "gateDAO", id: "a")
    let hidden = ReferenceNames.Target(daoKey: "gateDAO", id: "b")
    await names.want(shown)
    await names.want(hidden)
    #expect(names.names[shown] == "Main" && names.gone == [hidden])
  }

  @Test func aFormSavesThroughIt() async throws {
    let gate = try #require(try await x.gateDAO.find("a"))
    let record = Record(gate, in: "gateDAO", x: x, mode: .EDIT)
    record.draft.name = "Wide"
    #expect(await !record.save())
    #expect(record.refusal is TooWide)
    record.draft.name = "Narrow"
    #expect(await record.save())
    #expect(try await x.gateDAO.find("a")?.name == "Narrow")
  }

  @Test func pullingAListReadsTheServerAgainWhereThePhoneHasACopy() async throws
  {
    let copied = Context(box: x.box).with(
      "gateDAO",
      CachingDAO<Gate>(
        src: ClientDAO(daoKey: "gateDAO", box: QuietBox(server: x.box))
      )
    )
    let list = DAOList<Gate>(copied.dao("gateDAO"))
    await list.load()
    try await x.gateDAO.put(
      Gate {
        $0.id = "c"; $0.name = "Back"
      }
    )
    await list.load()
    #expect(list.rows.map(\.object.name) == ["Hidden", "Main"])
    await list.refresh()
    #expect(list.rows.map(\.object.name) == ["Back", "Hidden", "Main"])
  }

  @Test func aFormSaysThatAReadOnlyRowCannotBeChanged() async throws {
    let readOnly = x.with(
      EasyDAO(of: Gate.self, daoKey: "gateDAO", readOnly: true)
    )
    let gate = try #require(try await x.gateDAO.find("a"))
    let record = Record(gate, in: "gateDAO", x: readOnly, mode: .EDIT)
    record.draft.name = "Narrow"
    #expect(await !record.save())
    #expect(
      record.refusal.map(message) == "This can be read, but not changed."
    )
  }
}
