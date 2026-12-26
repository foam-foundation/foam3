/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import OSLog
import SwiftUI

// Model/ has the menu of the server, its handler and the settings of the list
// that it opens, as the maker writes them from foam3's models.

@MainActor extension Menu {
  /// The settings of the list that the menu opens; nil when it opens something
  /// else.
  var config: DAOControllerConfig? {
    DAOMenu2(json: handler)?.config.flatMap { $0.daoKey.isEmpty ? nil : $0 }
  }

  /// What the menu sets and the phone does not do. The server checks the
  /// permissions of a menu, and the phone does not get a menu that this person
  /// may not open. The words to find a menu by and its icon belong to the menu
  /// bar of the web, and almost every menu has them.
  func notFollowed(for model: any FObject.Type) -> [String] {
    let known = Self.properties.map(\.name)
    let onServer = ["readPredicate", "authenticate", "authorizationStatus"]
    let menuBar = ["keywords", "icon", "themeIcon"]
    let own = instance_.settings.filter {
      !(known + onServer + menuBar).contains($0)
    }
    // foam3 has one other handler with the settings of a list
    let handler = String(json: handler["class"]) ?? DAOMenu2.classInfo.id
    return own
      + (handler == DAOMenu2.classInfo.id ? [] : ["handler: \(handler)"])
      + (config?.notFollowed(for: model) ?? [])
  }
}

@MainActor extension DAOControllerConfig {
  /// The model's own name for its rows stands over a list with no title.
  func title(of model: any FObject.Type) -> String {
    browseTitle.isEmpty ? model.classInfo.plural : browseTitle
  }

  /// What the menu lets a person do with the rows. The server is asked as well.
  /// Of the predicates of an action the phone knows True and False. With any
  /// other one it does not offer the action.
  var allows: Set<Permission> {
    Set(
      Permission.allCases.filter {
        let predicate = self[$0.predicate]
        return predicate.isNull || predicate["class"] == Self.always
      }
    )
  }

  private static var always: JSON { "foam.mlang.predicate.True" }
  private static var never: JSON { "foam.mlang.predicate.False" }

  /// Which rows of the DAO the list has; nil for all of them.
  var rows: Foam.Predicate? {
    predicate.isNull ? nil : Foam.Predicate(json: predicate)
  }

  /// The columns of the menu; nil for those of the model.
  func columns<Of: FObject>(of _: Of.Type) -> [any PropertyInfo]? {
    Of.properties(named: columnNames)
  }

  /// The texts that a search looks in; nil for those of the model. The web has
  /// filters for these columns too, and the phone has a filter for every
  /// column.
  func searched<Of: FObject>(of _: Of.Type) -> [any PropertyInfo]? {
    Of.properties(
      named: searchColumns.filter { name in
        Of.properties.contains {
          $0.name == name && $0 is Property<String> && !$0.isReference
        }
      }
    )
  }

  /// "name" is from A to Z, and "-name" from Z to A.
  func order<Of: FObject>(of _: Of.Type) -> Order? {
    order.lazy.compactMap { name in
      Of.properties(named: [name.replacing("-", with: "")])?.first.map {
        name.hasPrefix("-") ? DESC($0) : ASC($0)
      }
    }.first
  }

  private static var tableView: JSON { "foam.u2.table.TableView" }

  /// A menu can also name its columns in the view of its table.
  private var columnNames: [String] {
    let view = summaryView
    let isInView = view["class"] == Self.tableView && !view["columns"].isNull
    return (isInView ? [JSON](json: view["columns"]) ?? [] : tableColumns)
      .map { column in
        // a column with settings of its own is a list that starts with its name
        if case .array(let parts) = column {
          parts.first?.text ?? ""
        } else {
          column.text
        }
      }
  }

  func notFollowed(for model: any FObject.Type) -> [String] {
    let known = Self.properties.map(\.name)
    // the phone never offers to copy a row
    var found = instance_.settings.filter {
      !(known + ["copyPredicate"]).contains($0)
    }
    for permission in Permission.allCases {
      let predicate = self[permission.predicate]
      if !predicate.isNull,
        ![Self.always, Self.never].contains(predicate["class"])
      {
        found.append("\(permission.predicate): the action is not offered")
      }
    }
    if !summaryView.isNull, summaryView["class"] != Self.tableView {
      found.append("summaryView: \(summaryView["class"].text)")
    }
    let names = Set(model.properties.map(\.name))
    for name in columnNames where !names.contains(name) {
      found.append("the column \(name)")
    }
    if order.count > 1 { found.append("order: only its first column is used") }
    return found
  }

  private subscript(name: String) -> JSON { instance_.values[name] ?? .null }
}

extension Instance {
  /// The names of the values that say something. A value of false or of
  /// nothing is the default of every setting that the phone does not know.
  fileprivate var settings: [String] {
    values.filter { ![.null, .bool(false), "", .array([])].contains($0.value) }
      .keys.sorted()
  }
}

extension FObject {
  fileprivate static func properties(named names: [String])
    -> [any PropertyInfo]?
  {
    let found = names.compactMap { name in
      properties.first { $0.name == name }
    }
    return found.isEmpty ? nil : found
  }
}

/// The menus of the person that open a DAO which the app has a model for
/// (foam3's VerticalMenu). A new menu row on the server is a new screen here.
public struct DAOMenus: View {
  let x: Context
  @State private var groups: [Branch]?
  @State private var problem: (any Error)?
  @State private var names: ReferenceNames
  @Environment(\.foamLook) private var look

  public init(x: Context) {
    self.x = x
    _names = State(initialValue: ReferenceNames(x: x))
  }

  /// The menus under one parent.
  struct Branch: Identifiable, Equatable {
    let parent: Menu?
    var menus: [Menu]
    var id: String { parent?.id ?? "" }
  }

  public var body: some View {
    List(groups ?? []) { group in
      Section {
        ForEach(group.menus) { menu in
          if let config = menu.config {
            NavigationLink {
              DAOController(x: x, config: config)
            } label: {
              Text(verbatim: menu.label)
            }
            .listRowBackground(look.row)
          }
        }
      } header: {
        if let parent = group.parent { Text(verbatim: parent.label) }
      }
    }
    .foamList()
    .overlay {
      if let problem {
        ProblemPage(problem: problem) { Task { await load() } }
      } else if groups == nil {
        ProgressView()
      } else if groups == [] {
        ContentUnavailableView { Text("Nothing here yet", bundle: #bundle) }
      }
    }
    .unsentBar()
    .keepsInStep(names.unsent)
    .environment(names)
    .task { await load() }
  }

  private func load() async {
    do {
      groups = try await Self.groups(x)
      problem = nil
    } catch is CancellationError {} catch {
      if groups == nil { problem = error }
    }
  }

  /// All of them, in the order of the menu on the web.
  static func menus(_ x: Context) async throws -> [Menu] {
    try await groups(x).flatMap(\.menus)
  }

  static func groups(_ x: Context) async throws -> [Branch] {
    let dao: any DAO<Menu> = x.dao("menuDAO")
    let tree = MenuTree(try await dao.select())
    var groups: [Branch] = []
    for (menu, parent) in tree.inOrder {
      guard let model = menu.config.flatMap({ x.models[$0.daoKey] }) else {
        continue
      }
      NotFollowed.report(menu, menu.notFollowed(for: model))
      if let place = groups.firstIndex(where: { $0.parent == parent }) {
        groups[place].menus.append(menu)
      } else {
        groups.append(Branch(parent: parent, menus: [menu]))
      }
    }
    return groups
  }
}

/// The menus as the web lists them: those under a parent by their `order`, and
/// by their label where that is the same. A menu that is not enabled is left
/// out with all that is under it.
struct MenuTree {
  private(set) var inOrder: [(menu: Menu, parent: Menu?)] = []
  private let children: [String: [Menu]]

  init(_ menus: [Menu]) {
    let ids = Set(menus.map(\.id))
    // a parent that this person may not see is as none
    children = Dictionary(grouping: menus) {
      ids.contains($0.parent) && $0.parent != $0.id ? $0.parent : ""
    }
    add(under: nil)
  }

  private mutating func add(under parent: Menu?) {
    let sorted = (children[parent?.id ?? ""] ?? []).filter(\.enabled).sorted {
      $0.order != $1.order
        ? $0.order < $1.order
        : $0.label.localizedStandardCompare($1.label) == .orderedAscending
    }
    inOrder += sorted.map { ($0, parent) }
    for menu in sorted { add(under: menu) }
  }
}

/// Tells a developer, once for each menu, what the menu sets and the phone does
/// not do. The web would do it, so the two would differ and nobody would know
/// why.
enum NotFollowed {
  private static let log = Logger(subsystem: "foam", category: "menus")
  private static var reported: Set<String> = []

  /// Whether this was the first time for the menu.
  @discardableResult
  static func report(_ menu: Menu, _ settings: [String]) -> Bool {
    guard !settings.isEmpty, reported.insert(menu.id).inserted else {
      return false
    }
    #if DEBUG
      log.warning(
        """
        The menu \(menu.id, privacy: .public) has settings that the phone does \
        not follow: \(settings.joined(separator: ", "), privacy: .public)
        """
      )
    #endif
    return true
  }
}

/// The menus as the sections of one screen ask for them: one read for all.
final class SharedMenus {
  private let x: Context
  private var read: Task<[Menu], any Error>?

  init(x: Context) { self.x = x }

  /// What a person may do with the rows of a DAO where they meet them outside
  /// its menu. With no menu they only read them; nil when the server gave no
  /// answer.
  func allows(_ daoKey: String) async -> Set<Permission>? {
    let read = self.read ?? Task { [x] in try await DAOMenus.menus(x) }
    self.read = read
    guard let menus = try? await read.value else {
      // the next one asks again
      if self.read == read { self.read = nil }
      return nil
    }
    return menus.compactMap(\.config).filter { $0.daoKey == daoKey }
      .reduce(into: []) { $0.formUnion($1.allows) }
  }

  func forget() { read = nil }
}
