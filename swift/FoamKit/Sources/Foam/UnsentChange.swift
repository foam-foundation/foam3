/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// What an unsent change waits for.
public enum WaitsFor: Int, FoamEnum {
  public static let id = "foam.dao.WaitsFor"

  /// A connection, or that the person signs in again. It goes out by itself.
  case CONNECTION
  /// A person: somebody else changed the same property.
  case CONFLICT
  /// A person: somebody else removed the row that was changed here.
  case REMOVED_ROW
  /// A person: somebody else changed the row that was removed here.
  case CHANGED_ROW
  /// A person: the server refused it.
  case REFUSAL
  /// A version of the app that can read it.
  case ANOTHER_VERSION
  /// A person: it points at a new row that was discarded on this phone.
  case DISCARDED_ROW

  public var label: String { "\(self)" }
  public var isForPerson: Bool { self != .CONNECTION }
  /// The person has to choose between their row and that of the server.
  var isChoice: Bool {
    [.CONFLICT, .REMOVED_ROW, .CHANGED_ROW].contains(self)
  }
}

/// A change of one row that the server does not have yet. All changes of a row
/// are one: the row before the first of them, and the row as the person wants
/// it. It is a row of `x.unsent`. foam3's StoreAndForwardDAO has a DAOOperation
/// for each call in this place, in memory.
public struct UnsentChange: FObject, Identifiable {
  public static let classInfo = ClassInfo(
    id: "foam.dao.UnsentChange",
    label: "Unsent Change",
    instances: ["foam.dao.UnsentChange"]
  )

  public static let ID_ = Property("id", of: classInfo, value: "")
  public static let DAO_KEY = Property("daoKey", of: classInfo, value: "")
  public static let OBJ_ID = Property("objId", of: classInfo, value: "")
  public static let CREATED = Property<Date?>(
    "created",
    of: classInfo,
    value: nil
  )
  public static let IS_NEW = Property("isNew", of: classInfo, value: false)
  public static let BEFORE = Property<JSON>(
    "before",
    of: classInfo,
    value: .null
  )
  public static let WANTED = Property<JSON>(
    "wanted",
    of: classInfo,
    value: .null
  )
  public static let SENT = Property<JSON>("sent", of: classInfo, value: .null)
  public static let THEIRS = Property<JSON>(
    "theirs",
    of: classInfo,
    value: .null
  )
  public static let CONFLICTS = Property<[String]>(
    "conflicts",
    of: classInfo,
    value: []
  )
  public static let WAITS_FOR = Property(
    "waitsFor",
    of: classInfo,
    value: WaitsFor.CONNECTION
  )
  public static let REASON = Property("reason", of: classInfo, value: "")
  public static let FAILURES = Property("failures", of: classInfo, value: 0)
  public static let EDITS = Property("edits", of: classInfo, value: 0)
  public static let LINE = Property("line", of: classInfo, value: "")

  public static let properties: [any PropertyInfo] = [
    ID_, DAO_KEY, OBJ_ID, CREATED, IS_NEW, BEFORE, WANTED, SENT, THEIRS,
    CONFLICTS, WAITS_FOR, REASON, FAILURES, EDITS, LINE
  ]

  public var instance_: Instance
  public init(instance_: Instance) { self.instance_ = instance_ }

  public private(set) var id: String {
    get { self[Self.ID_] }
    set { self[Self.ID_] = newValue }
  }

  /// The DAO of the row.
  public private(set) var daoKey: String {
    get { self[Self.DAO_KEY] }
    set { self[Self.DAO_KEY] = newValue }
  }

  /// The key of the row in its DAO.
  public private(set) var objId: String {
    get { self[Self.OBJ_ID] }
    set { self[Self.OBJ_ID] = newValue }
  }

  /// When the row was first changed. The changes go out in this order.
  public private(set) var created: Date? {
    get { self[Self.CREATED] }
    set { self[Self.CREATED] = newValue }
  }

  /// The server never had the row, as far as this phone knows.
  public private(set) var isNew: Bool {
    get { self[Self.IS_NEW] }
    set { self[Self.IS_NEW] = newValue }
  }

  /// The row before the change, or null for a new row, and when nobody knows
  /// it.
  public private(set) var before: JSON {
    get { self[Self.BEFORE] }
    set { self[Self.BEFORE] = newValue }
  }

  /// The row that the person wants, or null when it is to be removed.
  public private(set) var wanted: JSON {
    get { self[Self.WANTED] }
    set { self[Self.WANTED] = newValue }
  }

  /// The row as it was last sent, as long as no answer came. The server can
  /// have it.
  private(set) var sent: JSON {
    get { self[Self.SENT] }
    set { self[Self.SENT] = newValue }
  }

  /// The row of the server that a person has to choose about.
  public private(set) var theirs: JSON {
    get { self[Self.THEIRS] }
    set { self[Self.THEIRS] = newValue }
  }

  /// The names of the properties that differ and that a person has to choose
  /// about.
  public private(set) var conflicts: [String] {
    get { self[Self.CONFLICTS] }
    set { self[Self.CONFLICTS] = newValue }
  }

  public private(set) var waitsFor: WaitsFor {
    get { self[Self.WAITS_FOR] }
    set { self[Self.WAITS_FOR] = newValue }
  }

  /// What the server said when it refused the change.
  public private(set) var reason: String {
    get { self[Self.REASON] }
    set { self[Self.REASON] = newValue }
  }

  /// How many times the server failed at this change.
  private(set) var failures: Int {
    get { self[Self.FAILURES] }
    set { self[Self.FAILURES] = newValue }
  }

  /// How many times the person changed the row.
  private(set) var edits: Int {
    get { self[Self.EDITS] }
    set { self[Self.EDITS] = newValue }
  }

  /// The line of the file that this change comes from, when it could not be
  /// read.
  public private(set) var line: String {
    get { self[Self.LINE] }
    set { self[Self.LINE] = newValue }
  }

  public var isRemoval: Bool { wanted.isNull && line.isEmpty }

  /// It was sent, and no answer came. So the server can have it.
  public var mayHaveArrived: Bool { !sent.isNull }

  static func id(_ daoKey: String, _ key: String) -> String {
    "\(daoKey)/\(key)"
  }

  private init(_ daoKey: String, _ key: String) {
    self.init()
    id = Self.id(daoKey, key)
    (self.daoKey, objId, created) = (daoKey, key, .now)
  }

  /// A line of the list on the phone that this version of the app cannot read.
  /// It is never thrown away.
  init(unreadable line: Data) {
    self.init()
    self.line = String(decoding: line, as: UTF8.self)
    id = Self.id("", JSON.string(self.line).fingerprint)
    (created, waitsFor) = (.now, .ANOTHER_VERSION)
  }
}

// MARK: What the person does

extension UnsentChange {
  /// Where an edit started: from a row, from a new one, or nobody knows.
  enum Start<Of: FObject> {
    case row(Of), new, unknown
    /// Nobody said it, so it is the row that the phone or the server has. A
    /// change of this phone that still waits is not in it.
    case found(Of)

    var row: Of? {
      switch self {
      case .row(let row), .found(let row): row
      case .new, .unknown: nil
      }
    }
    var isNew: Bool { if case .new = self { true } else { false } }
  }

  /// The change of a row after an edit, which joins a change that waits
  /// already. It is nil when there is nothing to send.
  static func edit<Of: FObject>(
    _ old: UnsentChange?,
    _ daoKey: String,
    from start: Start<Of>,
    to row: Of
  ) -> UnsentChange? {
    var change = old ?? UnsentChange(daoKey, row.key), start = start
    if let old, case .found(let found) = start {
      start = .row(old.laid(over: found) ?? found)
    }
    if old == nil {
      (change.before, change.isNew) = (start.row.json, start.isNew)
    }
    change.join(row, from: start)
    change.isEdited()
    let isKnown = change.isNew || !change.before.isNull
    if isKnown, !change.isNew, change.sent.isNull,
      let before = Of(json: change.before),
      let wanted = Of(json: change.wanted),
      StoredProperty.changed(from: before, to: wanted).isEmpty
    {
      return nil
    }
    return change
  }

  /// The form can have started before the last send, so its row can have older
  /// values of others. Only what the person changed in it counts.
  private mutating func join<Of: FObject>(_ row: Of, from start: Start<Of>) {
    guard let old = Of(json: wanted) else { return wanted = row.json }
    if let start = start.row {
      isStarted(from: start, to: row, over: old)
      wanted = old.with(changesFrom: start, to: row).json
    } else {
      // the last send took values of others along, and nobody knows whether
      // this row has older ones
      if !sent.isNull, !isNew { (before, sent) = (.null, .null) }
      wanted = row.json
    }
  }

  /// The person saw a newer value of somebody else, and changed that one. So
  /// it is what their change starts from.
  private mutating func isStarted<Of: FObject>(
    from start: Of,
    to row: Of,
    over old: Of
  ) {
    guard !isNew, var before = Of(json: before) else { return }
    for property in StoredProperty.changed(from: start, to: row)
    where !property.isSame(start, old) {
      property.copy(from: start, to: &before)
    }
    self.before = before.json
  }

  /// The change after the row was removed. It is nil when the server never got
  /// the row.
  static func removal<Of: FObject>(
    _ old: UnsentChange?,
    _ daoKey: String,
    of row: Of
  ) -> UnsentChange? {
    if let old, old.isNew, old.sent.isNull { return nil }
    var change = old ?? UnsentChange(daoKey, row.key)
    if old == nil { change.before = row.json }
    change.wanted = .null
    change.isEdited()
    return change
  }

  private mutating func isEdited() {
    edits += 1
    isDecided()
  }

  /// The app that runs now cannot send it.
  mutating func isOfAnotherVersion() { waitsFor = .ANOTHER_VERSION }

  mutating func hasNoTarget() { waitsFor = .DISCARDED_ROW }

  /// It goes out again, whatever it waited for.
  mutating func isDecided() {
    (waitsFor, reason, failures) = (.CONNECTION, "", 0)
    (theirs, conflicts) = (.null, [])
  }
}

// MARK: What the sender does

extension UnsentChange {
  enum Step<Of: FObject> {
    /// The server has it already.
    case done(Of?)
    case put(Of), remove(Of)
    /// A person has to decide.
    case ask
  }

  /// Compares the change with the row of the server, and says what to do. The
  /// change is then written down as it goes out, before it goes out.
  mutating func start<Of: FObject>(over there: Of?) -> Step<Of> {
    guard !isRemoval else { return startRemoval(over: there) }
    guard let mine = Of(json: wanted), isReadable(as: Of.self) else {
      waitsFor = .ANOTHER_VERSION
      return .ask
    }
    guard let there else {
      guard isNew else { return ask(.REMOVED_ROW) }
      sent = wanted
      return .put(mine)
    }
    let merge = Merge(
      before: isNew ? Of() : Of(json: before),
      mine: mine,
      sent: Of(json: sent),
      theirs: there
    )
    guard merge.conflicts.isEmpty else {
      return ask(.CONFLICT, there, merge.conflicts)
    }
    guard merge.isChange else { return .done(there) }
    (before, isNew) = (there.json, false)
    (wanted, sent) = (merge.row.json, merge.row.json)
    return .put(merge.row)
  }

  /// The row of the server must be the one that the person removed, in all that
  /// a person can edit.
  private mutating func startRemoval<Of: FObject>(over there: Of?) -> Step<Of> {
    guard let there else { return .done(nil) }
    let known = [before, sent].compactMap { Of(json: $0) }
    let editable = Set(
      Of.properties.filter { $0.visibility(.EDIT, there) == .RW }.map(\.name)
    )
    let changed = StoredProperty.all(in: known + [there]).filter { property in
      editable.contains(property.name)
        && !known.contains { property.isSame($0, there) }
    }
    guard changed.isEmpty else {
      return ask(.CHANGED_ROW, there, changed.map(\.name))
    }
    return .remove(there)
  }

  private mutating func ask<Of: FObject>(
    _ why: WaitsFor,
    _ there: Of? = nil,
    _ names: [String] = []
  ) -> Step<Of> {
    (waitsFor, theirs, conflicts) = (why, there.json, names)
    return .ask
  }

  /// The server has the row that was sent. What the person changed during the
  /// send is left, on top of the row that the server answered. It is nil when
  /// nothing is left.
  func isSaved<Of: FObject>(_ row: Of, as answer: Of) -> UnsentChange? {
    var rest = self
    (rest.before, rest.sent, rest.isNew) = (answer.json, .null, false)
    guard !isRemoval, let wanted = Of(json: wanted) else {
      return isRemoval ? rest : nil
    }
    guard !StoredProperty.changed(from: row, to: wanted).isEmpty else {
      return nil
    }
    rest.wanted = answer.with(changesFrom: row, to: wanted).json
    return rest
  }

  /// The server removed the row. A person who saved it again meanwhile wants a
  /// new one.
  func isRemoved() -> UnsentChange? {
    guard !isRemoval else { return nil }
    var rest = self
    (rest.before, rest.sent, rest.isNew) = (.null, .null, true)
    return rest
  }

  /// The server said no. After an error that can be over the next time, the
  /// change goes out again, a few times.
  mutating func isRefused(_ error: any Error, tries: Int = 1) {
    failures += 1
    reason = Self.reason(error)
    if failures >= tries { waitsFor = .REFUSAL }
  }

  private static func reason(_ error: any Error) -> String {
    (error as? any LocalizedError)?.errorDescription ?? ""
  }

  /// Whether this app can read every value that the person changed.
  func isReadable<Of: FObject>(as _: Of.Type) -> Bool {
    guard line.isEmpty else { return false }
    if isRemoval { return true }
    guard let wanted = Of(json: wanted) else { return false }
    let start = Of(json: before) ?? Of()
    return StoredProperty.changed(from: start, to: wanted).allSatisfy {
      $0.isReadable(in: wanted)
    }
  }
}

// MARK: What a person decides

extension UnsentChange {
  /// The values of the person stand, over the row that they were shown.
  mutating func takeMine<Of: FObject>(as _: Of.Type) {
    if waitsFor == .REMOVED_ROW { (isNew, before, sent) = (true, .null, .null) }
    if let theirs = Of(json: theirs) {
      wanted = laid(over: theirs).json
      (before, sent, isNew) = (theirs.json, .null, false)
    }
    isDecided()
  }

  /// The other person's values stand where both changed the same, and the
  /// other changes still go out. It is nil when there are none.
  func takingTheirs<Of: FObject>(as _: Of.Type) -> UnsentChange? {
    guard waitsFor == .CONFLICT, let theirs = Of(json: theirs),
      var wanted = laid(over: theirs)
    else { return nil }
    for property in StoredProperty.all(in: [theirs, wanted])
    where conflicts.contains(property.name) {
      property.copy(from: theirs, to: &wanted)
    }
    guard !StoredProperty.changed(from: theirs, to: wanted).isEmpty else {
      return nil
    }
    var rest = self
    (rest.before, rest.wanted) = (theirs.json, wanted.json)
    (rest.sent, rest.isNew) = (.null, false)
    rest.isDecided()
    return rest
  }
}

extension UnsentChange {
  /// A row that arrives from the server, with this change on it: the values
  /// that the person changed, and the others as they are on the server. A row
  /// that the server does not have any more stays in sight.
  func laid<Of: FObject>(over row: Of?) -> Of? {
    guard !isRemoval else { return nil }
    guard let wanted = Of(json: wanted) else { return row }
    guard let row, let start = isNew ? Of() : Of(json: before) else {
      return wanted
    }
    return row.with(changesFrom: start, to: wanted)
  }

  /// The id of the row as the server takes it.
  func objectID<Of: FObject>(in _: Of.Type) -> JSON {
    Of(json: wanted.isNull ? before : wanted)?.objectID ?? .string(objId)
  }
}

extension FObject {
  /// A junction has no id of its own: its two ends are its id.
  static var isJunction: Bool {
    let names = properties.map(\.name)
    return !names.contains("id") && names.contains("sourceId")
  }

  /// The id as the server takes it. That of a junction has two parts.
  var objectID: JSON {
    guard Self.isJunction else { return self[Self.untypedID] }
    let end = { (name: String) in
      Self.properties.first { $0.name == name }.map { $0.stored(in: self) }
        ?? self.instance_.values[name] ?? .null
    }
    return [
      "class": .string(Self.classInfo.id + "Id"), "sourceId": end("sourceId"),
      "targetId": end("targetId")
    ]
  }
}

extension PropertyInfo {
  fileprivate func stored(in row: some FObject) -> JSON { get(row).json }
}
