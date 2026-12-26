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

/// The menus of the server, and the list that each of them opens.
struct MenuTests {
  private static func menu(
    _ id: String,
    _ more: [String: JSON] = [:],
    _ config: [String: JSON] = [:]
  ) -> Menu {
    Menu {
      ($0.id, $0.label) = (id, id.capitalized)
      $0.instance_.values.merge(more) { _, new in new }
      $0.handler = [
        "class": "foam.core.menu.DAOMenu2",
        "config": .object(
          config.merging([
            "class": "foam.comics.v2.DAOControllerConfig", "daoKey": "gateDAO"
          ]) { own, _ in own }
        )
      ]
    }
  }

  private static func submenu(_ id: String, _ more: [String: JSON] = [:])
    -> Menu
  {
    var menu = menu(id, more)
    menu.handler = ["class": "foam.core.menu.SubMenu"]
    return menu
  }

  private func groups(_ menus: [Menu]) async throws -> [[String]] {
    let x = Context(
      box: MemoryBox(["menuDAO": menus]),
      models: Context.served
    )
    return try await DAOMenus.groups(x).map { group in
      [group.parent?.id ?? "-"] + group.menus.map(\.id)
    }
  }

  @Test func menusAreUnderTheirParentsInTheOrderOfTheWeb() async throws {
    let found = try await groups([
      Self.menu("zebra", ["parent": "farm", "order": 1]),
      Self.menu("apple", ["parent": "farm"]),
      Self.menu("bean", ["parent": "farm"]),
      Self.menu("deep", ["parent": "yard"]),
      Self.submenu("yard", ["parent": "farm"]),
      Self.submenu("office", ["order": 5]), Self.submenu("farm"),
      Self.menu("bills", ["parent": "office"]), Self.menu("top"),
      Self.menu("orphan", ["parent": "secret"])
    ])
    #expect(
      found == [
        ["-", "orphan", "top"], ["office", "bills"],
        ["farm", "zebra", "apple", "bean"], ["yard", "deep"]
      ]
    )
  }

  @Test func aMenuThatIsNotEnabledTakesItsChildrenAlong() async throws {
    let found = try await groups([
      Self.submenu("farm", ["enabled": false]),
      Self.menu("gates", ["parent": "farm"]), Self.menu("top"),
      Self.menu("off", ["enabled": false])
    ])
    #expect(found == [["-", "top"]])
  }

  @Test func theListHasTheTitleOfTheMenuOrTheNameOfItsRows() throws {
    let plain = try #require(Self.menu("a").config)
    let titled = try #require(
      Self.menu("a", [:], ["browseTitle": "Our gates"]).config
    )
    #expect(plain.title(of: Gate.self) == Gate.classInfo.plural)
    #expect(titled.title(of: Gate.self) == "Our gates")
  }

  private static let gates = MemoryBox([
    "gateDAO": [("a", "Pond", "north"), ("b", "Lane", "south")].map { row in
      Gate { ($0.id, $0.name, $0.barnId) = row }
    }
  ])

  private func list(_ config: [String: JSON]) throws -> DAOList<Gate> {
    let config = try #require(Self.menu("a", [:], config).config)
    return DAOView<Gate>(
      daoKey: "gateDAO",
      title: "",
      allows: [],
      x: Context(box: Self.gates, models: Context.served),
      config: config
    ).list
  }

  @Test(
    arguments: [
      ["tableColumns": ["barnId", ["name", ["width": 80]]]],
      [
        "summaryView": [
          "class": "foam.u2.table.TableView", "columns": ["barnId", "name"]
        ]
      ]
    ] as [[String: JSON]]
  )
  func theColumnsOfAMenuWinOverThoseOfTheModel(_ config: [String: JSON]) throws
  {
    #expect(try list(config).columns.map(\.name) == ["barnId", "name"])
    #expect(try list([:]).columns.map(\.name) == Gate.tableColumns.map(\.name))
  }

  @Test func theRowsComeInTheOrderOfTheMenu() async throws {
    for (order, ids) in [("name", ["b", "a"]), ("-name", ["a", "b"])] {
      let list = try list(["order": [.string(order)]])
      await list.load()
      #expect(list.rows.map(\.id) == ids)
    }
  }

  @Test func aSearchLooksInTheTextsOfTheMenu() async throws {
    let list = try list(["searchColumns": ["id", "barnId"]])
    list.query.text = "a"
    await list.load()
    #expect(list.rows.map(\.id) == ["a"], "and not in the name, as in Lane")
    #expect(try self.list(["searchColumns": ["barnId"]]).canSearch)
  }

  @Test func anActionIsOfferedOnlyWhenThePhoneKnowsThatItMay() throws {
    let config = try #require(
      Self.menu(
        "a",
        [:],
        [
          "createPredicate": ["class": "foam.mlang.predicate.True"],
          "editPredicate": ["class": "foam.mlang.predicate.False"],
          "deletePredicate": ["class": "foam.mlang.predicate.Eq"]
        ]
      ).config
    )
    #expect(config.allows == [.create, .export, .import])
  }

  @Test func whatThePhoneDoesNotFollowIsReportedOnceForEachMenu() {
    let quiet = Self.menu(
      "quiet",
      ["parent": "farm", "order": 3, "readPredicate": ["class": "x"]],
      [
        "browseTitle": "Gates", "hideQueryBar": false,
        "copyPredicate": ["class": "foam.mlang.predicate.False"],
        "deletePredicate": ["class": "foam.mlang.predicate.False"]
      ]
    )
    #expect(quiet.notFollowed(for: Gate.self) == [])
    #expect(!NotFollowed.report(quiet, []))

    let loud = Self.menu(
      "loud",
      ["icon": "gate.svg", "parameters": ["a": 1]],
      [
        "cannedQueries": [["label": "Open"]], "hideQueryBar": true,
        "editPredicate": ["class": "foam.mlang.predicate.Eq"],
        "order": ["name", "width"], "summaryView": ["class": "x.Cards"],
        "tableColumns": ["name", "noSuch"]
      ]
    )
    let settings = loud.notFollowed(for: Gate.self)
    #expect(
      settings == [
        "parameters", "cannedQueries", "hideQueryBar",
        "editPredicate: the action is not offered", "summaryView: x.Cards",
        "the column noSuch", "order: only its first column is used"
      ]
    )
    #expect(NotFollowed.report(loud, settings))
    #expect(!NotFollowed.report(loud, settings))
  }
}
