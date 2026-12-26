/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// Picks a row of another DAO by its name.
struct ReferenceField<Value: FoamValue>: View {
  let property: any PropertyInfo
  let daoKey: String
  @Binding var value: Value
  @Environment(ReferenceNames.self) private var names
  @State private var isPicking = false

  var body: some View {
    // a DAO that the app has no model for cannot be picked from
    if let model = names.x.models[daoKey] {
      Button {
        isPicking = true
      } label: {
        VStack(alignment: .leading, spacing: 4) {
          FieldLabel(property: property)
          HStack {
            if value.json.isUnset {
              Text("Choose", bundle: #bundle).foregroundStyle(.tint)
            } else {
              ReferenceText(target: .init(daoKey: daoKey, id: value.json))
                .foregroundStyle(.primary)
            }
            Spacer()
            Image(systemName: "chevron.up.chevron.down").font(.footnote)
              .foregroundStyle(.secondary).accessibilityHidden(true)
          }
        }
        .contentShape(.rect)
      }
      .buttonStyle(.plain)
      .sheet(isPresented: $isPicking) { sheet(model).foamSheet() }
    }
  }

  private func sheet<Of: FObject>(_: Of.Type) -> AnyView {
    AnyView(
      ReferencePicker<Of>(
        title: property.label,
        list: DAOList(names.x.dao(daoKey)),
        canClear: !property.isRequired && !value.json.isUnset
      ) { row in
        if let row {
          names.set(row, in: daoKey)
          if let id = Value(json: row[Of.untypedID]) { value = id }
        } else if let none = Value(json: value.json.none) {
          value = none
        }
      }
    )
  }
}

extension JSON {
  var isUnset: Bool { [.null, "", 0].contains(self) }
  /// The empty id of the same type.
  fileprivate var none: JSON { if case .int = self { 0 } else { "" } }
}

private struct ReferencePicker<Of: FObject>: View {
  let title: String
  @State var list: DAOList<Of>
  let canClear: Bool
  let onPick: (Of?) -> Void
  @Environment(\.dismiss) private var dismiss
  @Environment(\.foamLook) private var look

  var body: some View {
    NavigationStack {
      List {
        Group {
          if canClear {
            Button {
              pick(nil)
            } label: {
              Text("None", bundle: #bundle).foregroundStyle(.secondary)
            }
          }
          ForEach(list.rows) { row in
            Button {
              pick(row.object)
            } label: {
              Text(verbatim: row.object.toSummary()).frame(
                maxWidth: .infinity,
                alignment: .leading
              ).contentShape(.rect)
            }
            .buttonStyle(.plain)
          }
          MoreRows(list: list)
        }
        .listRowBackground(look.row)
      }
      .foamList()
      .overlay { ListState(list: list) }
      .navigationTitle(Text(verbatim: title))
      .searchable(text: $list.query.text)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button {
            dismiss()
          } label: {
            Text("Cancel", bundle: #bundle)
          }
        }
      }
      .loads(list)
    }
  }

  private func pick(_ row: Of?) {
    onPick(row)
    dismiss()
  }
}
