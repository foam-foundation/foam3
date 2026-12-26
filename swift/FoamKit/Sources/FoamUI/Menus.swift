/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// A menu of the server that opens a DAO (foam3's foam.core.menu.Menu with a
/// DAOMenu2).
public struct FoamMenu: FObject, Identifiable {
  public static let classInfo = ClassInfo(
    id: "foam.core.menu.Menu",
    label: "Menu",
    instances: ["foam.core.menu.Menu"]
  )
  static let ID_ = Property<String>("id", of: classInfo, value: "")
  static let LABEL = Property<String>("label", of: classInfo, value: "")
  static let HANDLER = Property<JSON>("handler", of: classInfo, value: .null)
  public static let properties: [any PropertyInfo] = [ID_, LABEL, HANDLER]

  public var instance_: Instance
  public init(instance_: Instance) { self.instance_ = instance_ }

  public var id: String { self[Self.ID_] }
  public var label: String { self[Self.LABEL] }
  var config: JSON { self[Self.HANDLER]["config"] }
  /// The DAO that it opens; "" when it opens something else.
  var daoKey: String { String(json: config["daoKey"]) ?? "" }
  /// Which rows of the DAO the menu shows, as foam3's DAOControllerConfig has
  /// it; nil for all of them.
  var predicate: Foam.Predicate? {
    let stored = config["predicate"]
    return stored.isNull ? nil : Foam.Predicate(json: stored)
  }

  /// A menu can remove a permission, also for a person who has that permission.
  var allows: Set<Permission> {
    Set(
      Permission.allCases.filter {
        config[$0.predicate]["class"] != "foam.mlang.predicate.False"
      }
    )
  }

  public func toSummary() -> String { label }
}

/// The menus of the person that open a DAO which the app has a model for. A new
/// menu row on the server is a new screen here.
public struct DAOMenus: View {
  let x: Context
  @State private var menus: [FoamMenu]?
  @State private var problem: (any Error)?
  @Environment(\.foamLook) private var look

  public init(x: Context) { self.x = x }

  public var body: some View {
    List(menus ?? []) { menu in
      NavigationLink {
        DAOController(
          x: x,
          daoKey: menu.daoKey,
          title: menu.label,
          allows: menu.allows,
          predicate: menu.predicate
        )
      } label: {
        Text(verbatim: menu.label)
      }
      .listRowBackground(look.row)
    }
    .foamList()
    .overlay {
      if let problem {
        ProblemPage(problem: problem) { Task { await load() } }
      } else if menus == nil {
        ProgressView()
      } else if menus == [] {
        ContentUnavailableView { Text("Nothing here yet", bundle: #bundle) }
      }
    }
    .task { await load() }
  }

  private func load() async {
    do {
      menus = try await Self.menus(x)
      problem = nil
    } catch is CancellationError {} catch {
      if menus == nil { problem = error }
    }
  }

  static func menus(_ x: Context) async throws -> [FoamMenu] {
    let all: any DAO<FoamMenu> = x.dao("menuDAO")
    return try await all.select().filter { x.models[$0.daoKey] != nil }.sorted {
      $0.label.localizedStandardCompare($1.label) == .orderedAscending
    }
  }
}

/// The menus as the sections of one screen ask for them: one read for all.
final class SharedMenus {
  private let x: Context
  private var read: Task<[FoamMenu], any Error>?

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
    return menus.filter { $0.daoKey == daoKey }.reduce(into: []) {
      $0.formUnion($1.allows)
    }
  }

  func forget() { read = nil }
}
