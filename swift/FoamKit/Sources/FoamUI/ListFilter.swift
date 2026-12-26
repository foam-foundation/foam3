/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// The condition that a person sets for one field of the rows.
enum Condition: Hashable {
  /// It is one of these values, each as it travels.
  case oneOf(Set<JSON>)
  case contains(String)
  /// It lies between two ends, and both ends are included. A day is here as
  /// FOAM has it: noon in Greenwich.
  case between(JSON?, JSON?)

  var isEmpty: Bool {
    switch self {
    case .oneOf(let values): values.isEmpty
    case .contains(let text): text.trimmed.isEmpty
    case .between(let from, let to): from == nil && to == nil
    }
  }
}

/// How a field is filtered. It follows from the type of its values.
enum FilterKind { case choice, text, number, day }

/// A value that rows have in a field, and how many of them have it.
struct ValueInUse: Hashable {
  let value: JSON
  let count: Int
}

extension PropertyInfo {
  /// nil for a field that cannot be filtered: the server does not have a value
  /// that is worked out here, and cannot compare a nested record. An amount of
  /// money is only more or less than another of the same currency.
  var filterKind: FilterKind? {
    if expression != nil || name == "id" || view == .password || isUnitValue
      || visibility.isHiddenInView
    {
      return nil
    }
    if case .reference = view { return .choice }
    return switch Value.self {
    case is any FoamEnum.Type, is Bool.Type: .choice
    case is String.Type, is [String].Type: .text
    case is Int.Type, is Double.Type: .number
    case is Date?.Type: .day
    default: nil
    }
  }

  /// The condition as the server checks it.
  func predicates(for condition: Condition) -> [Foam.Predicate] {
    guard let property = self as? Property<Value> else { return [] }
    switch condition {
    case .oneOf(let values):
      let isOne = IN(property, values.compactMap(Value.init(json:)))
      return [
        isReference && values.contains(where: \.isUnset)
          ? OR(isOne, NOT(HAS(property))) : isOne
      ]
    // the keyboard puts a space after a word that it completes
    case .contains(let text): return [CONTAINS_IC(property, text.trimmed)]
    case .between(let from, let to):
      let isDay = filterKind == .day
      let least = (isDay ? from.map(startOfDay) : from).flatMap { end($0, .up) }
        .map { GTE(property, $0) }
      let most =
        isDay
        ? to.map(startOfNextDay).flatMap(Value.init(json:)).map {
          LT(property, $0)
        } : to.flatMap { end($0, .down) }.map { LTE(property, $0) }
      // the server puts what has no date before every date
      let isSet = isDay && from == nil ? HAS(property) : nil
      return [least, most, isSet].compactMap(\.self)
    }
  }

  /// A field of whole numbers has nothing between 12 and 13, so "from 12.5" is
  /// from 13.
  private func end(_ json: JSON, _ rounding: FloatingPointRoundingRule)
    -> Value?
  {
    Value(json: json)
      ?? Double(json: json).flatMap { Int(exactly: $0.rounded(rounding)) }
      .flatMap { Value(json: .int($0)) }
  }

  private func startOfDay(_ noon: JSON) -> JSON { start(of: noon, plus: 0) }
  private func startOfNextDay(_ noon: JSON) -> JSON { start(of: noon, plus: 1) }

  /// The day that a person picked begins at midnight where they are. A field of
  /// days has them at noon in Greenwich.
  private func start(of noon: JSON, plus days: Int) -> JSON {
    guard let noon = Date(json: noon) else { return .null }
    var greenwich = Calendar(identifier: .gregorian), here = greenwich
    (greenwich.timeZone, here.timeZone) = (.gmt, view == .day ? .gmt : .current)
    var day = greenwich.dateComponents([.year, .month, .day], from: noon)
    day.day? += days
    return here.date(from: day)?.json ?? .null
  }

  /// The values that rows have here. Those of the model's own list keep its
  /// order; of others the most used comes first.
  func valuesInUse<Of: FObject>(in dao: any DAO<Of>) async throws
    -> [ValueInUse]
  {
    guard let property = self as? Property<Value> else { return [] }
    async let all = dao.count()
    let groups = try await dao.select(GroupBy(property, Count())).groups
    var counts = Dictionary(
      groups.compactMap { key, count in
        (key.isEmpty ? value : Self.value(named: key)).map {
          ($0.json, count.value)
        }
      },
      uniquingKeysWith: +
    )
    if isReference {
      // the server leaves rows with null out of its groups
      counts = counts.filter { !$0.key.isUnset }
      let unset = try await all - counts.values.reduce(0, +)
      if unset > 0 { counts[value.json] = unset }
    }
    let used = counts.map { ValueInUse(value: $0, count: $1) }
    if let type = Value.self as? any FoamEnum.Type {
      let order = Self.order(type)
      return used.sorted { order[$0.value] ?? 0 < order[$1.value] ?? 0 }
    }
    return used.sorted { ($1.count, $0.value.text) < ($0.count, $1.value.text) }
  }

  /// The server names a group as Java writes the value: an enum by its name, a
  /// number by its digits.
  private static func value(named key: String) -> Value? {
    if let type = Value.self as? any FoamEnum.Type {
      return named(key, in: type) as? Value ?? Value(json: .string(key))
    }
    return Value(json: .string(key)) ?? Value(json: .bool(key == "true"))
  }

  private static func named<E: FoamEnum>(_ name: String, in _: E.Type) -> E? {
    E.allCases.first { "\($0)" == name }
  }

  private static func order<E: FoamEnum>(_: E.Type) -> [JSON: Int] {
    Dictionary(E.allCases.enumerated().map { ($1.json, $0) }) { first, _ in
      first
    }
  }

  /// A value of this field as a person reads it. A reference has its name on
  /// the server, so it is not here.
  func text(for json: JSON) -> String? {
    Value(json: json).flatMap { Self.text(for: $0, view) }
  }
}

/// The fields that a list can be filtered by. Each change is applied at once,
/// so the list behind the sheet follows.
struct FilterSheet<Of: FObject>: View {
  @Bindable var list: DAOList<Of>
  @Environment(ReferenceNames.self) private var names
  @Environment(\.dismiss) private var dismiss
  @Environment(\.foamLook) private var look

  var body: some View {
    let (columns, others) = Self.fields(names.x, list.columns)
    NavigationStack {
      Form {
        Group {
          Section { rows(columns) }
          if !others.isEmpty {
            Section {
              rows(others)
            } header: {
              Text("Other fields", bundle: #bundle)
            }
          }
        }
        .listRowBackground(look.row)
      }
      .formStyle(.grouped)
      .foamList()
      .navigationTitle(Text("Filters", bundle: #bundle))
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button {
            list.query.filters = [:]
          } label: {
            Text("Clear all", bundle: #bundle)
          }.disabled(list.query.filters.isEmpty)
        }
        ToolbarItem(placement: .confirmationAction) {
          Button {
            dismiss()
          } label: {
            Text("Done", bundle: #bundle)
          }
        }
      }
    }
  }

  private func rows(_ fields: [any PropertyInfo]) -> some View {
    ForEach(fields, id: \.name) { field in
      NavigationLink {
        // a pushed page takes its environment from the stack, not from this
        // sheet
        FilterPage(property: field, list: list).environment(names)
      } label: {
        LabeledContent {
          ConditionText(
            property: field,
            condition: list.query.filters[field.name]
          )
        } label: {
          Text(verbatim: field.label)
        }
      }
    }
  }

  /// The columns of the table come first, because a person sees those.
  static func fields(
    _ x: Context,
    _ tableColumns: [any PropertyInfo] = Of.tableColumns
  ) -> (
    columns: [any PropertyInfo], others: [any PropertyInfo]
  ) {
    let
      fields = Of.sections.flatMap(\.properties).filter {
        $0.filterKind != nil && x.has($0)
      }, columns = tableColumns.map(\.name)
    return (
      columns.compactMap { name in fields.first { $0.name == name } },
      fields.filter { !columns.contains($0.name) }
    )
  }
}

/// The condition of a field, as a short text.
private struct ConditionText: View {
  let property: any PropertyInfo
  let condition: Condition?

  var body: some View {
    switch condition {
    case nil: Text("Any", bundle: #bundle)
    case .contains(let text): Text("“\(text)”", bundle: #bundle)
    case .oneOf(let values):
      if values.count > 1 {
        Text("\(values.count) chosen", bundle: #bundle)
      } else if let value = values.first {
        ValueText(property: property, value: value)
      }
    case .between(let from?, let to?):
      Text(verbatim: "\(text(of: from)) – \(text(of: to))")
    case .between(let from?, nil):
      Text("From \(text(of: from))", bundle: #bundle)
    case .between(nil, let to?): Text("Until \(text(of: to))", bundle: #bundle)
    case .between(nil, nil): EmptyView()
    }
  }

  private func text(of end: JSON) -> String {
    property.filterKind == .day
      ? Date(json: end)?.formatted(.day) ?? ""
      : property.text(for: end) ?? end.text
  }
}

/// One value of a field, or "None".
private struct ValueText: View {
  let property: any PropertyInfo
  let value: JSON

  var body: some View {
    if value.isUnset, case .reference = property.view {
      Text("None", bundle: #bundle).foregroundStyle(.secondary)
    } else if case .reference(let daoKey) = property.view {
      ReferenceText(target: .init(daoKey: daoKey, id: value))
    } else {
      Text(verbatim: property.text(for: value) ?? value.text)
    }
  }
}

private struct FilterPage<Of: FObject>: View {
  let property: any PropertyInfo
  @Bindable var list: DAOList<Of>
  @Environment(\.foamLook) private var look

  var body: some View {
    Group {
      if property.filterKind == .choice {
        ChoicePage(property: property, list: list, chosen: chosen)
      } else {
        Form { Group { editor }.listRowBackground(look.row) }
      }
    }
    .formStyle(.grouped)
    .foamList()
    .navigationTitle(Text(verbatim: property.label))
  }

  @ViewBuilder private var editor: some View {
    switch property.filterKind {
    case .text:
      TextField(text: text, prompt: Text("Contains", bundle: #bundle)) {
        Text("Contains", bundle: #bundle)
      }
    case .number: ends { NumberEnd(label: $0, end: $1) }
    case .day: ends { DateField(label: $0, isDay: true, date: $1.day) }
    case .choice, nil: EmptyView()
    }
  }

  private var condition: Condition? {
    get { list.query.filters[property.name] }
    nonmutating set {
      list.query.filters[property.name] =
        newValue?.isEmpty == true ? nil : newValue
    }
  }

  private var text: Binding<String> {
    Binding {
      if case .contains(let text) = condition { text } else { "" }
    } set: {
      condition = .contains($0)
    }
  }

  private var chosen: Binding<Set<JSON>> {
    Binding {
      if case .oneOf(let values) = condition { values } else { [] }
    } set: {
      condition = .oneOf($0)
    }
  }

  private var range: (from: JSON?, to: JSON?) {
    if case .between(let from, let to) = condition {
      (from, to)
    } else {
      (nil, nil)
    }
  }

  @ViewBuilder private func ends(_ field: (String, Binding<JSON?>) -> some View)
    -> some View
  {
    field(
      String(localized: "From", bundle: #bundle),
      Binding {
        range.from
      } set: {
        condition = .between($0, range.to)
      }
    )
    field(
      String(localized: "To", bundle: #bundle),
      Binding {
        range.to
      } set: {
        condition = .between(range.from, $0)
      }
    )
  }
}

/// The values that are in use. More than one can be chosen.
private struct ChoicePage<Of: FObject>: View {
  let property: any PropertyInfo
  let list: DAOList<Of>
  @Binding var chosen: Set<JSON>
  @State private var values: [ValueInUse]?
  @State private var problem: (any Error)?
  @Environment(\.foamLook) private var look

  var body: some View {
    List(values ?? [], id: \.value) { used in
      let isChosen = chosen.contains(used.value)
      Button {
        chosen.formSymmetricDifference([used.value])
      } label: {
        HStack {
          Image(systemName: isChosen ? "checkmark.circle.fill" : "circle")
            .foregroundStyle(
              isChosen ? AnyShapeStyle(.tint) : AnyShapeStyle(.tertiary)
            ).accessibilityHidden(true)
          ValueText(property: property, value: used.value).frame(
            maxWidth: .infinity,
            alignment: .leading
          )
          Text(used.count, format: .number).foregroundStyle(.secondary)
        }
        .contentShape(.rect)
      }
      .buttonStyle(.plain)
      .accessibilityAddTraits(isChosen ? .isSelected : [])
      .listRowBackground(look.row)
    }
    .overlay {
      if let problem {
        ProblemPage(problem: problem) { Task { await load() } }
      } else if values == nil {
        ProgressView()
      } else if values == [] {
        ContentUnavailableView { Text("Nothing here yet", bundle: #bundle) }
      }
    }
    .task { await load() }
  }

  private func load() async {
    do {
      let used = try await property.valuesInUse(
        in: list.filteredDAO(without: property.name)
      )
      // what is chosen stays there to be taken away, also when no row has it
      // any more
      values =
        used
        + chosen.subtracting(used.map(\.value)).map {
          ValueInUse(value: $0, count: 0)
        }
      problem = nil
    } catch is CancellationError {} catch { problem = error }
  }
}

/// One end of a range of numbers. An empty field sets no end, and 0 is a
/// number.
private struct NumberEnd: View {
  let label: String
  @Binding var end: JSON?
  @State private var text = ""

  var body: some View {
    LabeledContent(label) {
      TextField(label, text: $text, prompt: Text("Any", bundle: #bundle))
        .typing(.number).multilineTextAlignment(.trailing).labelsHidden()
    }
    .onAppear {
      text =
        end.flatMap(Double.init(json:))?.formatted(.number.grouping(.never))
        ?? ""
    }
    .onChange(of: text) {
      end = CellNumber.read(text.trimmed).map { number in
        Int(exactly: number).map(JSON.int) ?? .double(number)
      }
    }
  }
}

extension String {
  var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}

extension Binding where Value == JSON? {
  fileprivate var day: Binding<Date?> {
    Binding<Date?> {
      wrappedValue.flatMap(Date.init(json:))
    } set: {
      wrappedValue = $0?.json
    }
  }
}
