/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// A property value that is a record or a list of records (foam3's
/// FObjectProperty and FObjectArray). The one record may be nil.
nonisolated protocol NestedRecords: FoamValue {
  associatedtype Nested: FObject
  static var isList: Bool { get }
  var records: [Nested] { get }
  init(records: [Nested])
}

nonisolated extension Optional: NestedRecords where Wrapped: FObject {
  static var isList: Bool { false }
  var records: [Wrapped] { map { [$0] } ?? [] }
  init(records: [Wrapped]) { self = records.last }
}

nonisolated extension Array: NestedRecords where Element: FObject {
  static var isList: Bool { true }
  var records: [Element] { self }
  init(records: [Element]) { self = records }
}

extension NestedRecords {
  /// The names of the records, as one text. Empty for a class with nothing to
  /// show.
  @MainActor var names: String {
    Nested.sections.isEmpty
      ? "" : records.map(\.nameWhenNested).formatted(.list(type: .and))
  }
}

extension FObject {
  /// The name of a record inside another record. It may have no name and no id:
  /// then its first values are its name.
  @MainActor var nameWhenNested: String {
    let name = toSummary()
    if name != key { return name }
    let values = Self.tableColumns.compactMap { $0.text(in: self) }.prefix(3)
    return values.isEmpty
      ? Self.classInfo.label : values.joined(separator: ", ")
  }
}

/// The page of a nested record, for the form that opens it.
struct NestedPage: Identifiable, Hashable {
  let id = UUID()
  let view: AnyView

  static func == (a: NestedPage, b: NestedPage) -> Bool { a.id == b.id }
  func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

/// The nested records of a property: a row for each, which opens its page, and
/// a button for a new one.
struct NestedRows<Of: FObject, Value: NestedRecords>: View {
  let property: Property<Value>
  let draft: Draft<Of>
  let canEdit: Bool
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    let records = property.get(draft.draft).records,
      problem = draft.problem(property)
    ForEach(Array(records.enumerated()), id: \.offset) { place, record in
      Button {
        open(place)
      } label: {
        NestedRow(
          property: place == 0 ? property : nil,
          name: record.nameWhenNested,
          problem: problem == .nested ? message(at: place) : nil
        )
      }
      .buttonStyle(.plain)
      .swipeActions {
        if canEdit {
          Button(role: .destructive) {
            draft.nestedDraft(property, at: place).removeFromOuterRecord()
          } label: {
            Text("Remove", bundle: #bundle)
          }
        }
      }
    }
    if canEdit, Value.isList || records.isEmpty,
      !Value.Nested.classInfo.isAbstract
    {
      VStack(alignment: .leading, spacing: 4) {
        if records.isEmpty { FieldLabel(property: property) }
        Button {
          open(nil)
        } label: {
          Text("Add \(Value.Nested.classInfo.label)", bundle: #bundle).frame(
            maxWidth: .infinity,
            alignment: .leading
          ).contentShape(.rect)
        }
        .buttonStyle(.borderless)
      }
    }
    if canEdit {
      FieldNote(
        property: property,
        problem: problem == .nested ? nil : problem?.message
      )
    }
  }

  /// What is wrong in the record at a place, so a person knows which one to
  /// open.
  private func message(at place: Int) -> String? {
    let nested = draft.nestedDraft(property, at: place)
    return nested.firstProblem.map { property, problem in
      let message = names.currencies.message(
        for: problem,
        of: property,
        in: nested.draft
      )
      return "\(property.label): \(message)"
    }
  }

  private func open(_ place: Int?) {
    draft.opened = NestedPage(
      view: AnyView(
        NestedView(
          draft: draft.nestedDraft(property, at: place),
          canEdit: canEdit,
          isNew: place == nil
        )
      )
    )
  }
}

private struct NestedRow: View {
  let property: (any PropertyInfo)?
  let name: String
  let problem: String?

  var body: some View {
    HStack {
      VStack(alignment: .leading, spacing: 2) {
        if let property { FieldLabel(property: property) }
        Text(verbatim: name).lineLimit(3)
        if let problem {
          Text(verbatim: problem).font(.footnote).foregroundStyle(.red)
        }
      }
      Spacer()
      Image(systemName: "chevron.forward").font(.footnote.bold())
        .foregroundStyle(.tertiary).accessibilityHidden(true)
    }
    .contentShape(.rect)
    .accessibilityElement(children: .combine)
  }
}

/// The page of a nested record. It has no Save of its own: the record is saved
/// with its outer record.
private struct NestedView<Of: FObject>: View {
  @State var draft: Draft<Of>
  let canEdit: Bool
  let isNew: Bool
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    SectionedForm(nested: draft) {
      if canEdit, !isNew {
        Section {
          Button(role: .destructive) {
            draft.removeFromOuterRecord()
            dismiss()
          } label: {
            Text("Remove", bundle: #bundle)
          }
        }
      }
    }
    .navigationTitle(
      isNew
        ? Text("New \(Of.classInfo.label)", bundle: #bundle)
        : Text(verbatim: draft.data.nameWhenNested)
    )
  }
}
