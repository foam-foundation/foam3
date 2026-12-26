/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// The names of the rows that other rows point at. The ids that one screen asks
/// for at the same time go to the server in one query.
@Observable
final class ReferenceNames {
  struct Target: Hashable {
    let daoKey: String
    let id: JSON
  }

  let x: Context
  private(set) var names: [Target: String] = [:]
  /// Those that the server does not show: the row was deleted, or this person
  /// may not read it.
  private(set) var gone: Set<Target> = []
  /// Those that could not be read, such as with no connection.
  private(set) var unread: Set<Target> = []
  /// Those that a screen showed. An import and an export keep the names of
  /// other rows as well.
  @ObservationIgnored private var shown: Set<Target> = []
  @ObservationIgnored private var asked: Set<Target> = []
  @ObservationIgnored private var waiting: Set<Target> = []
  /// The sections of the screen share these, as they share the names.
  let menus: SharedMenus
  let currencies: Currencies
  let unsent: Unsent

  init(x: Context) {
    self.x = x
    menus = SharedMenus(x: x)
    currencies = Currencies(x: x)
    unsent = Unsent(x: x)
  }

  /// A screen opens. What waits is sent, and the phone gets what it needs for
  /// the time with no connection.
  func open() async {
    unsent.follow()
    await unsent.open()
    await currencies.fill(for: x)
  }

  /// Reads the names on the screens again, for a person who pulls to refresh:
  /// somebody else may have renamed or removed a row. The old names stay until
  /// then. The other names are read when somebody needs them.
  func readAgain() async {
    menus.forget()
    names = names.filter { shown.contains($0.key) }
    waiting.formUnion(shown)
    asked.formUnion(shown)
    await askAll()
    await currencies.readAgain()
  }

  func want(_ target: Target) async {
    shown.insert(target)
    guard asked.insert(target).inserted else { return }
    waiting.insert(target)
    // a task of its own: the row that asked first can go away, and the others
    // wait for the same answer
    await Task { await askAll() }.value
  }

  private func askAll() async {
    // the other rows of the screen ask in the same moment
    await Task.yield()
    try? await Task.sleep(for: .milliseconds(10))
    let all = waiting
    waiting = []
    for (daoKey, targets) in Dictionary(grouping: all, by: \.daoKey) {
      guard let model = x.models[daoKey] else { continue }
      // no answer: the next screen may ask again
      do {
        let found = try await read(model, daoKey, targets.map(\.id))
        unread.subtract(targets)
        for target in targets {
          if found.contains(target) {
            gone.remove(target)
          } else {
            names[target] = nil
            gone.insert(target)
          }
        }
      } catch {
        asked.subtract(targets)
        unread.formUnion(targets)
      }
    }
  }

  /// The names of all these rows at once, for a file. A row that is gone has
  /// none.
  func all(_ targets: Set<Target>) async throws -> [Target: String] {
    for (daoKey, unknown) in Dictionary(
      grouping: targets.filter { names[$0] == nil && !$0.id.isUnset },
      by: \.daoKey
    ) {
      if let model = x.models[daoKey] {
        try await read(model, daoKey, unknown.map(\.id))
      }
    }
    return names.filter { targets.contains($0.key) }
  }

  /// The names of all rows of a DAO, to find a row by its name.
  func everything(in daoKey: String) async throws -> [Target: String] {
    if let model = x.models[daoKey] { try await read(model, daoKey, nil) }
    return names.filter { $0.key.daoKey == daoKey }
  }

  /// A row was renamed or made.
  @discardableResult func set(_ object: some FObject, in daoKey: String)
    -> Target
  {
    let target = Target(
      daoKey: daoKey,
      id: object[type(of: object).untypedID]
    )
    names[target] = object.toSummary()
    return target
  }

  @discardableResult
  private func read<Of: FObject>(_: Of.Type, _ daoKey: String, _ ids: [JSON]?)
    async throws -> Set<Target>
  {
    let dao: any DAO<Of> = x.dao(daoKey)
    var found: Set<Target> = []
    for row in try await (ids.map { dao.where(IN(Of.untypedID, $0)) } ?? dao)
      .select()
    {
      found.insert(set(row, in: daoKey))
    }
    return found
  }
}
