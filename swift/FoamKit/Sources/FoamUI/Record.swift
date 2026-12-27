/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// A record as a person reads or types it: what there is to see of it, and what
/// is not valid yet. It knows no DAO.
@Observable
class Draft<Of: FObject> {
  fileprivate(set) var data: Of
  /// What the person typed so far.
  var draft: Of { didSet { updateOuter?(isNew && !isDirty ? nil : draft) } }
  fileprivate(set) var mode: ControllerMode
  /// The fields that the person has been in. Only those show what is wrong with
  /// them.
  fileprivate(set) var visited: Set<String> = []
  /// A nested record that is open on a page of its own.
  var opened: NestedPage?

  let x: Context
  /// For a nested record: puts it into its outer record; nil removes it there.
  @ObservationIgnored private var updateOuter: ((Of?) -> Void)?
  /// A new nested record in which nothing is typed yet, so it is not in the
  /// outer record.
  @ObservationIgnored private var isNew = false

  init(_ data: Of, x: Context, mode: ControllerMode) {
    self.data = data
    draft = data
    self.mode = mode
    self.x = x
  }

  /// What the person typed. A field that is worked out from it is not saved:
  /// the server would keep the value of today. One that they typed over is,
  /// also when it is what was worked out before.
  var changed: [any PropertyInfo] {
    Of.properties.filter {
      $0.isSet(in: draft)
        && (!$0.isSame(draft, data)
          || $0.expression != nil && !$0.isSet(in: data))
    }
  }
  var isDirty: Bool { !changed.isEmpty }
  var isValid: Bool { firstProblem == nil }
  var firstProblem: (property: any PropertyInfo, what: Invalid)? {
    editable.lazy.compactMap { property in
      self.invalid(property, in: self.draft).map { (property, $0) }
    }.first
  }

  /// What there is to see of the row as it is typed so far. The number of a
  /// section stays when another one comes or goes.
  var sections: [(offset: Int, element: SectionAxiom<Of>)] {
    Of.sections.enumerated().filter { $0.element.isAvailable.allows(draft) }
  }

  /// A person can only mend what they can change.
  var editable: [any PropertyInfo] {
    sections.flatMap(\.element.properties).filter {
      x.has($0) && visibility(of: $0) == .RW
    }
  }

  /// How a property is shown while a person reads or types.
  func visibility(of property: any PropertyInfo) -> DisplayMode {
    property.visibility(mode, draft)
  }

  func isEditable(_ property: any PropertyInfo) -> Bool {
    editable.contains { $0.name == property.name }
  }

  private func invalid(_ property: any PropertyInfo, in row: Of) -> Invalid? {
    property.problem(in: row)
      ?? (property.autoValidate && !isNestedValid(property, in: row)
        ? .nested : nil)
  }

  private func isNestedValid(_ property: some PropertyInfo, in row: Of) -> Bool
  {
    if let value = property.get(row) as? any NestedRecords {
      areValid(value)
    } else {
      true
    }
  }

  private func areValid<Value: NestedRecords>(_ value: Value) -> Bool {
    value.records.allSatisfy {
      Draft<Value.Nested>($0, x: x, mode: mode).isValid
    }
  }

  /// Save is off while a field is wrong, so its message shows also when the
  /// person was not in the field: when the saved value was wrong already, and
  /// when a change in another field made it wrong, such as a start that is
  /// moved after the end.
  func problem(_ property: any PropertyInfo) -> Invalid? {
    let problem = invalid(property, in: draft)
    if visited.contains(property.name) || wasWrong(property) { return problem }
    if case .message = problem,
      property.checks.contains(where: { $0.reads(any: visited) })
    {
      return problem
    }
    return nil
  }

  private func wasWrong(_ property: any PropertyInfo) -> Bool {
    mode == .EDIT && isDirty && property.isSame(draft, data)
      && invalid(property, in: data) != nil
  }

  func leave(_ property: any PropertyInfo) { visited.insert(property.name) }

  /// As if it was never typed.
  func undo(_ property: any PropertyInfo) {
    for name in [property.name, property.shortName].compactMap(\.self) {
      draft.instance_.values[name] = data.instance_.values[name]
    }
  }

  /// A nested record as a draft of its own: what is typed in it is typed here
  /// too. Without `place` it is a new one, which is in this record only while
  /// something is typed in it.
  func nestedDraft<Value: NestedRecords>(
    _ property: Property<Value>,
    at place: Int? = nil
  ) -> Draft<Value.Nested> {
    let old = place.map { property.get(draft).records[$0] }
    var record = old ?? Value.Nested()
    if old == nil { record.runFactories() }
    let nested = Draft<Value.Nested>(record, x: x, mode: mode)
    var place = place
    nested.isNew = place == nil
    nested.updateOuter = { [self] typed in
      var records = property.get(draft).records
      switch (place, typed) {
      case (let at?, let typed?): records[at] = typed
      case (let at?, nil): (_, place) = (records.remove(at: at), nil)
      case (nil, let typed?):
        (_, place) = (records.append(typed), records.count - 1)
      case (nil, nil): return
      }
      property.set(&draft, Value(records: records))
      leave(property)
    }
    return nested
  }

  func removeFromOuterRecord() {
    updateOuter?(nil)
    // a field that ends its editing late does not bring it back
    updateOuter = nil
  }
}

/// One row of a DAO while a person reads, makes or changes it.
@Observable
final class Record<Of: FObject>: Draft<Of> {
  private(set) var isBusy = false
  private(set) var refusal: (any Error)?
  private(set) var canUpdate = false
  private(set) var canRemove = false
  /// The row is saved, and its link to the record of the relationship can be
  /// missing.
  private(set) var isUnlinked = false
  /// A new row was sent and the answer got lost, so the server can have the
  /// row.
  private(set) var mayBeSaved = false

  /// A new row that was sent with an id of ours. When that save failed, the
  /// server can still have the row: the answer got lost.
  @ObservationIgnored private var sent: Of?
  @ObservationIgnored private var isRemoved = false
  let daoKey: String
  private let dao: any DAO<Of>
  private let live: any DAO<Of>
  private let allows: Set<Permission>
  private let relationship: (any RelationshipOfRecord)?

  /// - relationship: what a new row will belong to.
  init(
    _ data: Of,
    in daoKey: String,
    x: Context,
    mode: ControllerMode,
    allows: Set<Permission> = Set(Permission.allCases),
    relationship: (any RelationshipOfRecord)? = nil
  ) {
    self.daoKey = daoKey
    self.relationship = relationship
    dao = x.dao(daoKey)
    self.allows = allows.possible(in: dao)
    live = x.live.dao(daoKey)
    var data = data
    relationship?.adaptTarget(&data)
    super.init(data, x: x, mode: mode)
  }

  /// The form of a new row. The factories of the model run once, before the
  /// person sees it, and the person can change what they gave.
  convenience init(
    newIn daoKey: String,
    x: Context,
    relationship: (any RelationshipOfRecord)? = nil
  ) {
    var new = Of()
    relationship?.adaptTarget(&new)
    new.runFactories()
    self.init(new, in: daoKey, x: x, mode: .CREATE, relationship: relationship)
  }

  /// The reference to the record is shown, and nobody can change it there.
  override func visibility(of property: any PropertyInfo) -> DisplayMode {
    let shown = super.visibility(of: property)
    return property.name == relationship?.targetProperty?.name
      && shown != .HIDDEN ? .DISABLED : shown
  }

  var isUnsaved: Bool { isDirty || isUnlinked || mayBeSaved }
  var canSave: Bool { isUnsaved && isValid && !isBusy }

  /// The row as it is now: the list that it came from can be old. What a person
  /// types is left alone.
  func load() async {
    async let permissions: Void = readPermissions()
    if mode == .VIEW, let now = try? await dao.find(data.key), mode == .VIEW,
      !isBusy
    {
      (data, draft) = (now, now)
    }
    await permissions
  }

  func readPermissions() async {
    async let update = x.has(
      .update,
      on: Of.self,
      id: data.key,
      within: allows,
      orUnknown: canWait
    )
    async let remove = x.has(
      .remove,
      on: Of.self,
      id: data.key,
      within: allows,
      orUnknown: canWait
    )
    (canUpdate, canRemove) = (await update, await remove)
  }

  /// A change waits on the phone while there is no connection.
  private var canWait: Bool { dao.traits.contains(.saf) }
  /// The person only reads, and nothing is on its way.
  var isSettled: Bool { mode == .VIEW && !isBusy }

  /// Shows what happens to the row, where the phone has a copy of its DAO.
  func follow() async {
    guard dao.traits.contains(.cache) else { return }
    for await _ in dao.signals() { await readAgain() }
  }

  /// Reads the row in the copy again. A form in which a person types never
  /// changes under their hands.
  func readAgain() async {
    guard dao.traits.contains(.cache), isSettled else { return }
    let now: Of?
    // no answer: the row stays as it was
    do { now = try await dao.find(data.key) } catch { return }
    guard isSettled, !isRemoved else { return }
    guard let now else { return refusal = RowIsGone() }
    if refusal is RowIsGone { refusal = nil }
    (data, draft) = (now, now)
  }

  func edit() {
    draft = data
    visited = []
    refusal = nil
    mode = .EDIT
  }

  func cancel() {
    draft = data
    refusal = nil
    mode = .VIEW
  }

  /// A changed row goes on top of the newest one, so what somebody else changed
  /// meanwhile in another field stays. In the same field nothing is saved: the
  /// form goes on from the newest row, and the next save is a choice. A DAO
  /// with `saf` does the same once more when the change goes out, for what the
  /// phone did not know yet.
  @discardableResult
  func save() async -> Bool {
    await work {
      relationship?.adaptTarget(&draft)
      if mode == .EDIT {
        data = try await change(newest())
      } else if !canWait, let sent, let there = try await live.find(sent.key) {
        // it did arrive, so what the person typed since then is a change of it
        (data, mode, mayBeSaved, isUnlinked) = (
          sent, .EDIT, false,
          relationship != nil && relationship?.targetProperty == nil
        )
        data = try await change(there)
      } else {
        data = try await create()
      }
      draft = data
      do { try await relationship?.add(data, x) } catch {
        (mode, isUnlinked) = (.EDIT, true)
        throw error
      }
      (mode, isUnlinked, mayBeSaved) = (.VIEW, false, false)
    }
  }

  /// The row of the server. Where a change can wait, it is the one that the
  /// phone has. An older row must not take its place: a `put` of that one would
  /// undo what somebody else changed.
  private func newest() async throws -> Of {
    let rows = canWait ? dao : live
    guard let there = try await rows.find(data.key) else { throw RowIsGone() }
    return there
  }

  /// The row with what the person typed on it.
  private func typed(over row: Of) -> Of {
    var row = row
    for property in changed { Self.copy(property, from: draft, to: &row) }
    return row
  }

  private func change(_ there: Of) async throws -> Of {
    let mine = changed,
      theirs = mine.filter {
        !$0.isSame(there, data) && !$0.isSame(there, draft)
      }
    if mine.isEmpty { return there }
    let newest = typed(over: there)
    if !theirs.isEmpty {
      (data, draft) = (there, newest)
      throw ChangedByOther(fields: theirs.map { .init($0, in: there) })
    }
    return try await dao.put(newest)
  }

  /// The row gets its id here, so that a second try is about the same row. A
  /// number is for the server to give.
  private func create() async throws -> Of {
    var new = draft
    if let id = Of.idInfo as? Property<String>, id.get(new).isEmpty,
      !isEditable(id)
    {
      id.set(&new, sent.map(id.get) ?? randomGUID())
      sent = new
    }
    do { return try await dao.put(new) } catch
      where !isSurelyNotSaved(error)
    {
      mayBeSaved = true
      throw new[Of.untypedID].isUnset ? AnswerLost() : error
    } catch is URLError where canWait { throw NeedsConnection() }
  }

  func remove() async -> Bool {
    await work {
      try await dao.remove(data)
      isRemoved = true
    }
  }

  /// The action runs on the newest row. It can take a while, so what it changed
  /// goes on the row that is the newest one then, as in `save`.
  @discardableResult
  func run(_ action: Action<Of>) async -> Bool {
    await work {
      let there = try await newest()
      var changed = there
      // somebody else may have done it meanwhile: then the page shows that, and
      // the button goes
      if action.isAvailable.allows(there), action.isEnabled.allows(there) {
        try await action.run(&changed, x)
      }
      // an action that calls a service changes nothing here, but the row on the
      // server can be another one now
      if changed.json == there.json {
        data = try await afterService(there)
        draft = data
        return
      }
      (data, draft) = (there, changed)
      // nobody typed it, so it does not stay on the page when it is not saved
      defer { draft = data }
      data = try await change(newest())
    }
  }

  private func afterService(_ row: Of) async throws -> Of {
    // without an answer the copy stays as it is
    if dao.traits.contains(.cache) { try? await dao.refresh() }
    return try await newest()
  }

  @discardableResult
  private func work(_ job: () async throws -> Void) async -> Bool {
    guard !isBusy else { return false }
    isBusy = true
    defer { isBusy = false }
    do {
      try await job()
      refusal = nil
      return true
    } catch {
      refusal = error
      return false
    }
  }

  private static func copy(
    _ property: some PropertyInfo,
    from: Of,
    to: inout Of
  ) { property.set(&to, property.get(from)) }
}

extension Context {
  /// Whether the list offers it and the person has the permission.
  /// - isOffered: the answer when nobody knows. The server checks each change
  ///   as well, so one that can wait is offered with no connection.
  func has<Of: FObject>(
    _ permission: Permission,
    on _: Of.Type,
    id: String? = nil,
    within allowed: Set<Permission>,
    orUnknown isOffered: Bool = false
  ) async -> Bool {
    guard allowed.contains(permission) else { return false }
    do {
      return try await check(
        Of.classInfo.permission(permission.rawValue, id: id)
      )
    } catch let error as RemoteException {
      return error.isSignedOut && isOffered
    } catch { return isOffered && !(error is CancellationError) }
  }

  /// Whether the person can make a new row, and link it to the record of the
  /// relationship.
  func canCreate<Of: FObject>(
    _: Of.Type,
    daoKey: String,
    within allowed: Set<Permission>,
    in relationship: (any RelationshipOfRecord)? = nil
  ) async -> Bool {
    let dao: any DAO<Of> = dao(daoKey)
    guard !Of.classInfo.isAbstract,
      await has(
        .create,
        on: Of.self,
        within: allowed.possible(in: dao),
        orUnknown: dao.traits.contains(.saf)
      )
    else { return false }
    guard let relationship else { return true }
    return (try? await relationship.canAdd(self)) ?? false
  }
}

extension Set<Permission> {
  /// What a DAO lets anybody do. The rows of one that cannot be changed can
  /// still be read and exported.
  func possible(in dao: any DAO) -> Self {
    dao.traits.contains(.readOnly) ? intersection([.export]) : self
  }
}
