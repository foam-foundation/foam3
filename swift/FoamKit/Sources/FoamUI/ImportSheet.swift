/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// The rows of a file, and what each of them would do here. Nothing is saved
/// before `save`.
@Observable
final class RowImport<Of: FObject> {
  enum Outcome: Equatable {
    case new, changed, same
    /// It cannot be saved, or the server refused it, and why.
    case wrong(String), refused(String)
    case saved
  }

  struct Line: Identifiable {
    /// The number of its row in the file.
    let id: Int
    let record: Record<Of>
    fileprivate(set) var outcome: Outcome
    /// What a person should look at. The row can still be saved.
    var warning: String?
  }

  private(set) var lines: [Line] = []
  /// The columns of the file that nothing is taken from.
  private(set) var unused: [String] = []
  /// How many rows have an id that is not in the DAO.
  private(set) var unknownIDs = 0
  private(set) var isRead = false
  private(set) var isSaving = false
  private(set) var problem: (any Error)?
  var isStopping = false

  private let file: RowFile
  private let daoKey: String
  private let allows: Set<Permission>
  private let names: ReferenceNames
  private let locale: Locale
  /// The names of rows that references point at, and the DAOs of which all
  /// names are read.
  @ObservationIgnored private var known: [ReferenceNames.Target: String] = [:]
  @ObservationIgnored private var searched: Set<String> = []

  init(
    _ file: RowFile,
    into daoKey: String,
    allows: Set<Permission>,
    names: ReferenceNames,
    locale: Locale = .current
  ) {
    self.locale = locale
    self.file = file
    self.daoKey = daoKey
    self.allows = allows
    self.names = names
  }

  /// A refused row can be tried again.
  var waiting: Int { lines.count { isWaiting($0.outcome) } }
  var saved: Int { lines.count { $0.outcome == .saved } }
  private func isWaiting(_ outcome: Outcome) -> Bool {
    switch outcome {
    case .new, .changed, .refused: true
    case .same, .wrong, .saved: false
    }
  }

  func read() async {
    guard !isRead else { return }
    do {
      problem = nil
      // whether a field can be changed may depend on the others, and to look a
      // name up takes time, so references come last
      let columns = file.columns.compactMap { column in
        Of.property(under: column).map { (column, $0) }
      }.filter(isTaken).sorted { !$0.1.isReference && $1.1.isReference }
      let there = try await existing()
      known = try await names.all(
        Set(
          there.values.flatMap { row in
            columns.compactMap { $0.1.target(in: row) }
          }
        )
      )
      var ignored: [String] = file.columns.filter { column in
        !columns.contains { $0.0 == column }
      }
      var lines: [Line] = [], seen: [JSON: Int] = [:]
      unknownIDs = 0
      for row in file.rows {
        let id = id(of: row), old = id.flatMap { there[$0] }
        if id != nil, old == nil { unknownIDs += 1 }
        var line = try await line(row, columns, old, &ignored)
        // an id can overwrite only where it is saved: of a row that is there,
        // or where a person may type the id of a new one
        if let id,
          old != nil || Of.idInfo.map(line.record.isEditable) == true
        {
          if let first = seen[id] {
            // the second would overwrite the first, and nobody would see it
            line = Line(
              id: row.number,
              record: line.record,
              outcome: .wrong(
                String(
                  localized:
                    "Row \(first) has the same id. A row with no id makes a new one.",
                  bundle: #bundle
                )
              )
            )
          } else {
            seen[id] = row.number
          }
        }
        lines.append(line)
        // a long file does not stop the screen
        if lines.count.isMultiple(of: 50) { await Task.yield() }
      }
      (self.lines, unused, isRead) = (lines, ignored, true)
    } catch is CancellationError {} catch { problem = error }
  }

  /// Saves one row after the other. After a refused row it goes on with the
  /// next one. Without a connection it stops.
  func save() async {
    (isSaving, isStopping) = (true, false)
    defer { isSaving = false }
    for place in lines.indices
    where isWaiting(lines[place].outcome) && !isStopping {
      let record = lines[place].record
      if await record.save() {
        lines[place].outcome = .saved
      } else if let refusal = record.refusal {
        lines[place].outcome =
          switch refusal {
          // a second try would overwrite what the other person wrote, and here
          // nobody can choose between the two
          case let theirs as ChangedByOther: .wrong(theirs.message)
          case is AnswerLost: .wrong(message(for: refusal))
          default: .refused(message(for: refusal))
          }
        if refusal is URLError || refusal is AnswerLost
          || refusal is NeedsConnection
        {
          return
        }
      }
    }
  }

  private func isTaken(_: String, _ property: any PropertyInfo) -> Bool {
    file.isJSON || property.isWhollyInCell
  }

  private func id(of row: RowFile.Row) -> JSON? {
    guard let property = Of.idInfo,
      let column = file.columns.first(where: {
        Of.property(under: $0)?.name == "id"
      }), let cell = row.cells[column]
    else { return nil }
    let id: JSON? =
      switch cell {
      case .json(let json): json
      case .text(let text): Self.json(property, text)
      }
    return id?.isUnset == false ? id : nil
  }

  private static func json(_ property: some PropertyInfo, _ text: String)
    -> JSON?
  {
    property.value(ofCell: text)?.json
  }

  /// The rows of the DAO whose ids are in the file.
  private func existing() async throws -> [JSON: Of] {
    let ids = Array(Set(file.rows.compactMap(id)))
    let dao: any DAO<Of> = names.x.live.dao(daoKey)
    var there: [JSON: Of] = [:]
    for start in stride(from: 0, to: ids.count, by: 500) {
      for row in try await dao.where(
        IN(Of.untypedID, ids[start..<min(start + 500, ids.count)])
      ).select() { there[row[Of.untypedID]] = row }
    }
    return there
  }

  private func record(_ old: Of?) -> Record<Of> {
    Record(
      old ?? Of(),
      in: daoKey,
      x: names.x,
      mode: old == nil ? .CREATE : .EDIT,
      allows: allows
    )
  }

  private func line(
    _ row: RowFile.Row,
    _ columns: [(String, any PropertyInfo)],
    _ old: Of?,
    _ ignored: inout [String]
  ) async throws -> Line {
    let record = record(old)
    // an amount is read with the currency that the row has after the others
    for isUnitValue in [false, true] {
      let columns = columns.filter { $0.1.isUnitValue == isUnitValue }
      if let wrong = try await take(row, columns, &ignored, in: record) {
        return Line(id: row.number, record: record, outcome: .wrong(wrong))
      }
    }
    return Line(
      id: row.number,
      record: record,
      outcome: outcome(of: record),
      warning: warning(row, columns, record)
    )
  }

  /// Puts the cells of these columns into the record. The answer is what is
  /// wrong with one of them.
  private func take(
    _ row: RowFile.Row,
    _ columns: [(String, any PropertyInfo)],
    _ ignored: inout [String],
    in record: Record<Of>
  ) async throws -> String? {
    var typed: [(String, any PropertyInfo)] = []
    for (column, property) in columns {
      let zone =
        property.isTime ? ZonedColumn(column)?.zone ?? .current : .current
      guard let cell = row.cells[column],
        try await isDifferent(cell, property, zone, in: record)
      else { continue }
      typed.append((column, property))
      if property.isReference, !record.isEditable(property) { continue }
      do { try await put(property, cell, zone, in: record) } catch let wrong
        as WrongCell where record.isEditable(property)
      {
        return wrong.message
      } catch is WrongCell {}
    }
    // what a person cannot type in the form does not come in with a file either
    for (column, property) in typed where !record.isEditable(property) {
      record.undo(property)
      // the id has done its part: it found the row
      if property.name != "id", !ignored.contains(column) {
        ignored.append(column)
      }
    }
    return nil
  }

  /// A number that changes the row and that the person who wrote the file may
  /// have meant otherwise.
  private func warning(
    _ row: RowFile.Row,
    _ columns: [(String, any PropertyInfo)],
    _ record: Record<Of>
  ) -> String? {
    let changed = Set(record.changed.map(\.name))
    let warnings = columns.compactMap { column, property -> String? in
      guard changed.contains(property.name),
        case .text(let text) = row.cells[column],
        let unsure = Self.plain(text).split(whereSeparator: \.isNewline).map(
          String.init
        ).first(where: { CellNumber.isEitherWay($0, locale) }),
        let number = Double(unsure)
      else { return nil }
      let read = number.formatted(
        .number.precision(.fractionLength(3)).locale(locale)
      )
      return String(
        localized:
          """
          \(property.label): “\(unsure)” was read as \(read). Check that this is \
          right.
          """,
        bundle: #bundle
      )
    }
    return warnings.isEmpty ? nil : warnings.joined(separator: "\n")
  }

  private func outcome(of record: Record<Of>) -> Outcome {
    let isNew = record.mode == .CREATE
    if !record.isDirty {
      return isNew
        ? .wrong(
          String(localized: "Nothing in it can be saved.", bundle: #bundle)
        ) : .same
    }
    if !isNew, !allows.contains(.update) {
      return .wrong(String(localized: "You may not do this.", bundle: #bundle))
    }
    if let (property, invalid) = record.firstProblem {
      let message = names.currencies.message(
        for: invalid,
        of: property,
        in: record.draft
      )
      return .wrong("\(property.label): \(message)")
    }
    return isNew ? .new : .changed
  }

  /// Whether the cell has another value than the row. A spreadsheet may write
  /// the end of a line in another way.
  private func isDifferent(
    _ cell: RowFile.Cell,
    _ property: some PropertyInfo,
    _ zone: TimeZone,
    in record: Record<Of>
  ) async throws -> Bool {
    switch cell {
    case .json(let json): return json != property.get(record.data).json
    case .text(let text) where property.isUnitValue:
      let text = Self.plain(text)
      return try await amount(text, property, in: record)
        != property.get(record.data) as? Int
        && !(text.isEmpty && record.mode == .CREATE)
    case .text(let text):
      return Self.plain(text)
        != Self.plain(property.cell(in: record.data, known, zone))
        && !(text.isEmpty && record.mode == .CREATE)
        && !property.isSameDate(
          cell: Self.plain(text),
          in: zone,
          as: record.data
        )
    }
  }

  /// The amount in a cell. The same number is another amount in another
  /// currency, so it is read with the one that the row has by then.
  private func amount(
    _ text: String,
    _ property: any PropertyInfo,
    in record: Record<Of>
  ) async throws -> Int? {
    let precision = try await names.currencies.precision(
      of: property,
      in: record.draft
    )
    return UnitText.amount(ofCell: text, precision ?? 0, locale)
  }

  private func put<P: PropertyInfo>(
    _ property: P,
    _ cell: RowFile.Cell,
    _ zone: TimeZone,
    in record: Record<Of>
  ) async throws {
    let value: P.Value?
    switch cell {
    case .json(.null): value = property.value
    // a file that a person wrote has FEATURE for a kind, and 2026-12-25 for a
    // day
    case .json(let json):
      if case .reference(let daoKey) = property.view, !json.isUnset {
        try await check(json, in: daoKey, property)
      }
      value =
        P.Value(json: json)
        ?? String(json: json).flatMap { property.value(ofCell: $0) }
    case .text(let text):
      let text = Self.plain(text)
      value =
        if case .reference(let daoKey) = property.view, !text.isEmpty {
          try await row(text, in: daoKey, property)
        } else if property.isUnitValue {
          try await amount(text, property, in: record) as? P.Value
        } else { property.value(ofCell: text, in: zone) }
    }
    guard let value else {
      if P.Value.self == Date?.self {
        throw WrongCell(
          message: property.view == .day
            ? String(
              localized: "\(property.label): write a date as 2026-12-25.",
              bundle: #bundle
            )
            : String(
              localized: "\(property.label): write a time as 2026-12-25 14:30.",
              bundle: #bundle
            )
        )
      }
      throw WrongCell(
        message: String(
          localized:
            "\(property.label): “\(Self.text(of: cell))” cannot be used here.",
          bundle: #bundle
        )
      )
    }
    property.set(&record.draft, value)
  }

  /// Another program may write a name where the id belongs, and the server
  /// would save it.
  private func check(
    _ id: JSON,
    in daoKey: String,
    _ property: any PropertyInfo
  ) async throws {
    guard names.x.models[daoKey] != nil else { return }
    let target = ReferenceNames.Target(daoKey: daoKey, id: id)
    if known[target] == nil { try await readNames(of: daoKey) }
    if known[target] == nil {
      throw WrongCell(
        message: String(
          localized: "\(property.label): there is no “\(id.text)”.",
          bundle: #bundle
        )
      )
    }
  }

  private func readNames(of daoKey: String) async throws {
    if searched.insert(daoKey).inserted {
      known.merge(try await names.everything(in: daoKey)) { _, new in new }
    }
  }

  /// The one row that has this name. Its id is accepted too, for a row with no
  /// name.
  private func row<P: PropertyInfo>(
    _ name: String,
    in daoKey: String,
    _ property: P
  ) async throws -> P.Value? {
    try await readNames(of: daoKey)
    let rows = known.filter { $0.key.daoKey == daoKey },
      named = rows.filter { $0.value == name }
    let found = named.isEmpty ? rows.filter { $0.key.id.text == name } : named
    if found.count > 1 {
      throw WrongCell(
        message: String(
          localized: "\(property.label): more than one is called “\(name)”.",
          bundle: #bundle
        )
      )
    }
    guard let id = found.first?.key.id else {
      throw WrongCell(
        message: String(
          localized: "\(property.label): there is no “\(name)”.",
          bundle: #bundle
        )
      )
    }
    return P.Value(json: id)
  }

  private static func plain(_ text: String) -> String {
    text.replacingOccurrences(of: "\r\n", with: "\n").trimmed
  }

  private static func text(of cell: RowFile.Cell) -> String {
    switch cell {
    case .text(let text): text
    case .json(let json): String(decoding: json.data, as: UTF8.self)
    }
  }
}

private struct WrongCell: Error { let message: String }

struct ImportSheet<Of: FObject>: View {
  @State var rows: RowImport<Of>
  let onChange: () -> Void
  @Environment(\.dismiss) private var dismiss
  @Environment(\.foamLook) private var look

  var body: some View {
    NavigationStack {
      List { if rows.isRead { Group { found }.listRowBackground(look.row) } }
        .foamList()
        .overlay {
          if let problem = rows.problem {
            ProblemPage(problem: problem) { Task { await rows.read() } }
          } else if !rows.isRead {
            ProgressView()
          }
        }
        .navigationTitle(Text("Import", bundle: #bundle))
        .toolbar { buttons }
    }
    .interactiveDismissDisabled(rows.isSaving)
    .task { await rows.read() }
  }

  @ViewBuilder private var found: some View {
    if rows.isSaving {
      ProgressView(
        value: Double(rows.saved),
        total: Double(rows.saved + rows.waiting)
      )
    }
    section(Text("Saved", bundle: #bundle)) { $0 == .saved }
    section(Text("Refused", bundle: #bundle), shown: .max) {
      if case .refused = $0 { true } else { false }
    }
    section(Text("With a problem", bundle: #bundle), shown: .max) {
      if case .wrong = $0 { true } else { false }
    }
    section(
      Text("New", bundle: #bundle),
      note: rows.unknownIDs > 0
        ? Text(
          "^[\(rows.unknownIDs) row](inflect: true) with an id that is not in this list",
          bundle: #bundle
        ) : nil
    ) { $0 == .new }
    section(Text("Changed", bundle: #bundle)) { $0 == .changed }
    section(Text("No change", bundle: #bundle), shown: 0) { $0 == .same }
    if !rows.unused.isEmpty {
      Section {
        Text(rows.unused, format: .list(type: .and))
      } header: {
        Text("Columns that are not used", bundle: #bundle)
      }
    }
  }

  private func section(
    _ title: Text,
    shown: Int = 5,
    note: Text? = nil,
    _ isIn: (RowImport<Of>.Outcome) -> Bool
  ) -> some View {
    ImportSection(
      title: title,
      lines: rows.lines.filter { isIn($0.outcome) },
      shown: shown,
      note: note
    )
  }

  @ToolbarContentBuilder private var buttons: some ToolbarContent {
    if rows.isSaving {
      ToolbarItem(placement: .cancellationAction) {
        Button {
          rows.isStopping = true
        } label: {
          Text("Stop", bundle: #bundle)
        }.disabled(rows.isStopping)
      }
    } else if rows.waiting > 0 {
      ToolbarItem(placement: .cancellationAction) {
        Button {
          dismiss()
        } label: {
          Text("Cancel", bundle: #bundle)
        }
      }
      ToolbarItem(placement: .confirmationAction) {
        Button(action: save) {
          Text("Import ^[\(rows.waiting) row](inflect: true)", bundle: #bundle)
        }
      }
    } else {
      ToolbarItem(placement: .confirmationAction) {
        Button {
          dismiss()
        } label: {
          Text("Done", bundle: #bundle)
        }
      }
    }
  }

  private func save() {
    Task {
      await rows.save()
      if rows.saved > 0 { onChange() }
    }
  }
}

/// How many rows there are of one kind, and the first of them. A problem is
/// always shown, because a person mends it in the file.
private struct ImportSection<Of: FObject>: View {
  let title: Text
  let lines: [RowImport<Of>.Line]
  let shown: Int
  let note: Text?
  @State private var isWhole = false

  /// A line with a warning is always shown: nobody presses "Show all" for it.
  private var first: [RowImport<Of>.Line] {
    Array(lines.prefix(shown))
      + lines.dropFirst(shown).filter { $0.warning != nil }
  }

  var body: some View {
    if !lines.isEmpty {
      Section {
        LabeledContent {
          Text(lines.count, format: .number)
        } label: {
          title
        }
        ForEach(isWhole ? lines : first) {
          ImportLine(line: $0)
        }
        if !isWhole, lines.count > first.count {
          Button {
            isWhole = true
          } label: {
            Text("Show all", bundle: #bundle)
          }
        }
      } footer: {
        note
      }
    }
  }
}

/// A row of the file: what it is called, and what is saved of it or what is
/// wrong. An import cannot be taken back, so each value is here.
private struct ImportLine<Of: FObject>: View {
  let line: RowImport<Of>.Line

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      VStack(alignment: .leading, spacing: 2) {
        Text("Row \(line.id)", bundle: #bundle).font(.caption).foregroundStyle(
          .secondary
        )
        Text(verbatim: line.record.draft.nameWhenNested).lineLimit(2)
      }
      switch line.outcome {
      case .wrong(let why), .refused(let why):
        Text(verbatim: why).font(.subheadline).foregroundStyle(.red)
      case .changed: ForEach(line.record.changed, id: \.name) { change($0) }
      case .new:
        ForEach(line.record.changed, id: \.name) {
          value(Text(verbatim: $0.label), $0, line.record.draft)
        }
      case .same, .saved: EmptyView()
      }
      if let warning = line.warning {
        Text(verbatim: warning).font(.subheadline).foregroundStyle(.orange)
      }
    }
    .accessibilityElement(children: .combine)
  }

  private func change(_ property: any PropertyInfo) -> some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: property.label).font(.subheadline)
      value(Text("Before", bundle: #bundle), property, line.record.data)
      value(Text("After", bundle: #bundle), property, line.record.draft)
    }
  }

  private func value(_ label: Text, _ property: any PropertyInfo, _ row: Of)
    -> some View
  {
    LabeledContent {
      PropertyText(property: property, object: row).foregroundStyle(.primary)
        .lineLimit(10)
    } label: {
      label.foregroundStyle(.secondary)
    }.font(.subheadline)
  }
}
