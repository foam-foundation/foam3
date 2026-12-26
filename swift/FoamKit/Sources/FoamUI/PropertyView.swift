/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// One property of a record: its label with the value under it, or with a field
/// to change it.
struct PropertyRow<Of: FObject>: View {
  let property: any PropertyInfo
  let draft: Draft<Of>

  var body: some View {
    let mode = draft.visibility(of: property)
    if mode == .HIDDEN {
      EmptyView()
    } else if let nested = nested(property, canEdit: mode == .RW) {
      nested
    } else if mode == .RW {
      EditRow(property: property, record: draft)
    } else {
      ReadRow(property: property, object: draft.draft)
    }
  }

  private func nested<P: PropertyInfo>(_ property: P, canEdit: Bool) -> AnyView?
  {
    (P.Value.self as? any NestedRecords.Type).flatMap {
      rows($0, property, canEdit)
    }
  }

  private func rows<Value: NestedRecords>(
    _: Value.Type,
    _ property: any PropertyInfo,
    _ canEdit: Bool
  ) -> AnyView? {
    (property as? Property<Value>).map {
      AnyView(NestedRows(property: $0, draft: draft, canEdit: canEdit))
    }
  }
}

struct ReadRow<Of: FObject>: View {
  let property: any PropertyInfo
  let object: Of

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: property.label).font(.caption).foregroundStyle(.secondary)
      PropertyText(property: property, object: object).textSelection(.enabled)
    }
    .accessibilityElement(children: .combine)
  }

  /// While reading, a field with nothing in it is left out. One that could not
  /// be worked out says so.
  static func isShown(_ property: any PropertyInfo, _ object: Of, _ x: Context)
    -> Bool
  {
    if property.isUnknown(in: object) || property.isUnitValue { return true }
    if case .reference = property.view {
      return x.has(property) && !isUnset(property, object)
    }
    return property.text(in: object) != nil
  }

  private static func isUnset(_ property: some PropertyInfo, _ object: Of)
    -> Bool
  {
    property.get(object) == property.value
  }
}

extension Context {
  /// False for a reference into a DAO that this app has no model for: there is
  /// no name to show, and nothing to choose from.
  func has(_ property: any PropertyInfo) -> Bool {
    if case .reference(let daoKey) = property.view {
      models[daoKey] != nil
    } else {
      true
    }
  }
}

/// A value as text, in a list, a table or a record.
struct PropertyText<Of: FObject>: View {
  let property: any PropertyInfo
  let object: Of

  var body: some View {
    if property.isUnknown(in: object) {
      NotWorkedOut()
    } else if case .reference(let daoKey) = property.view {
      ReferenceText(
        target: .init(daoKey: daoKey, id: Self.json(property, object))
      )
    } else if property.isUnitValue,
      let amount = Int(json: Self.json(property, object))
    {
      UnitValueText(amount: amount, unit: property.unit(in: object))
    } else {
      Text(verbatim: property.text(in: object) ?? "")
    }
  }

  private static func json(_ property: some PropertyInfo, _ object: Of) -> JSON
  {
    property.get(object).json
  }
}

/// The name of the row that a reference points at. An id means nothing to a
/// person, so it is never shown.
struct ReferenceText: View {
  let target: ReferenceNames.Target
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    Group {
      if let name = names.names[target] {
        Text(verbatim: name)
      } else if names.gone.contains(target) {
        Text("Not found", bundle: #bundle).foregroundStyle(.secondary)
      } else if names.unread.contains(target) {
        // an empty line would say that nothing is chosen
        Text("The name could not be read", bundle: #bundle)
          .foregroundStyle(.secondary)
      } else {
        Text(verbatim: " ")
      }
    }
    .task(id: target) {
      if ![.null, "", 0].contains(target.id) { await names.want(target) }
    }
  }
}

private struct EditRow<Of: FObject>: View {
  let property: any PropertyInfo
  let record: Draft<Of>
  @FocusState private var isFocused: Bool
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      field(property).focused($isFocused)
      // the field shows the default then, which a person can type over
      if property.isUnknown(in: record.draft) { NotWorkedOut().font(.footnote) }
      FieldNote(
        property: property,
        problem: record.problem(property).map {
          names.currencies.message(for: $0, of: property, in: record.draft)
        }
      )
    }
    .onChange(of: isFocused) { if !isFocused { record.leave(property) } }
  }

  private func field<P: PropertyInfo>(_ property: P) -> AnyView {
    @Bindable var record = record
    let value = Binding {
      property.get(record.draft)
    } set: {
      // a tap on a text field writes the same value back
      guard $0 != property.get(record.draft) else { return }
      property.set(&record.draft, $0)
      // a day, a switch or a choice is not typed: it has no focus to lose, so
      // it is done as soon as it changes
      if !isFocused { record.leave(property) }
    }
    if case .reference(let daoKey) = property.view {
      return AnyView(
        ReferenceField(property: property, daoKey: daoKey, value: value)
      )
    }
    if property.isUnitValue, let amount = value as? Binding<Int> {
      return AnyView(
        UnitValueField(
          property: property,
          unit: property.unit(in: record.draft),
          amount: amount
        )
      )
    }
    if let type = P.Value.self as? any EditableValue.Type {
      return Self.editor(type, property, value)
    }
    if let type = P.Value.self as? any FoamEnum.Type {
      return Self.choice(type, property, value)
    }
    // a value with no field of its own, such as a list of numbers, is only
    // shown
    return AnyView(ReadRow(property: property, object: record.draft))
  }

  private static func editor<Value: EditableValue>(
    _: Value.Type,
    _ property: any PropertyInfo,
    _ value: Any
  ) -> AnyView {
    guard let value = value as? Binding<Value> else {
      return AnyView(EmptyView())
    }
    return AnyView(Value.editor(property, value))
  }

  private static func choice<Value: FoamEnum>(
    _: Value.Type,
    _ property: any PropertyInfo,
    _ value: Any
  ) -> AnyView {
    guard let value = value as? Binding<Value> else {
      return AnyView(EmptyView())
    }
    return AnyView(
      Picker(property.label, selection: value) {
        ForEach(Array(Value.allCases), id: \.rawValue) {
          Text(verbatim: $0.label).tag($0)
        }
      }
    )
  }
}

/// The text under a field: what is wrong with it, or else the model's `help`.
struct FieldNote: View {
  let property: any PropertyInfo
  let problem: String?

  var body: some View {
    if let problem {
      Text(verbatim: problem).font(.footnote).foregroundStyle(.red)
    } else if !property.help.isEmpty {
      Text(verbatim: property.help).font(.footnote).foregroundStyle(.secondary)
    }
  }
}

/// The label over a field. A required field is marked from the start, not only
/// when it is wrong.
struct FieldLabel: View {
  let property: any PropertyInfo

  var body: some View {
    Group {
      if property.isRequired {
        Text(
          "\(property.label) · Required",
          bundle: #bundle,
          comment: "The label of a field that must be filled"
        )
      } else {
        Text(verbatim: property.label)
      }
    }
    .font(.caption).foregroundStyle(.secondary)
  }
}
