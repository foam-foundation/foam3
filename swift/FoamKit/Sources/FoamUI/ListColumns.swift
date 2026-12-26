/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// The columns that a person chose for the list of a DAO. Their names are saved
/// on this device. At first none are chosen.
enum ChosenColumns {
  static func key(_ daoKey: String) -> String { "foam.columns." + daoKey }

  /// Those that the model still has, in the order of the person.
  static func columns<Of: FObject>(_ saved: String, of _: Of.Type, _ x: Context)
    -> [any PropertyInfo]?
  {
    let all = offered(Of.self, x),
      columns = saved.split(separator: ",").compactMap { name in
        all.first { $0.name == name }
      }
    return columns.isEmpty ? nil : columns
  }

  static func offered<Of: FObject>(_: Of.Type, _ x: Context)
    -> [any PropertyInfo]
  {
    Of.sections.flatMap(\.properties).filter {
      x.has($0) && $0.view != .password && !$0.visibility.isHiddenInView
    }
  }

  static func saved(_ columns: [any PropertyInfo]) -> String {
    columns.map(\.name).joined(separator: ",")
  }
}

private extension PropertyInfo {
  /// A hidden column needs another id than a shown one. With one id, the list
  /// moves the row between the two parts, and the row gets no drag handle.
  var nameWhileHidden: String { "hidden " + name }
}

/// Which columns there are, and in which order.
struct ColumnsSheet<Of: FObject>: View {
  /// The names; empty for the columns of the menu or the model.
  @Binding var saved: String
  let list: DAOList<Of>
  let x: Context
  @Environment(\.dismiss) private var dismiss
  @Environment(\.foamLook) private var look

  private var shown: [any PropertyInfo] {
    get { ChosenColumns.columns(saved, of: Of.self, x) ?? list.columns }
    nonmutating set { saved = ChosenColumns.saved(newValue) }
  }

  private var others: [any PropertyInfo] {
    ChosenColumns.offered(Of.self, x).filter { offered in
      !shown.contains { $0.name == offered.name }
    }
  }

  var body: some View {
    NavigationStack {
      List {
        Group {
          Section {
            ForEach(shown, id: \.name) { column in
              // List's own button to remove a row is labelled "Delete", and
              // nothing is deleted here
              row(
                column,
                "minus.circle.fill",
                .red,
                Text("Hide \(column.label)", bundle: #bundle)
              ) { shown = shown.filter { $0.name != column.name } }
              // a list needs at least one column
              .disabled(shown.count == 1)
            }
            .onMove { from, to in
              var columns = shown
              columns.move(fromOffsets: from, toOffset: to)
              shown = columns
            }
          } header: {
            Text("Shown", bundle: #bundle)
          }
          if !others.isEmpty {
            Section {
              ForEach(others, id: \.nameWhileHidden) { column in
                row(
                  column,
                  "plus.circle.fill",
                  .green,
                  Text("Show \(column.label)", bundle: #bundle)
                ) { shown += [column] }
              }
            } header: {
              Text("Not shown", bundle: #bundle)
            }
          }
        }
        .listRowBackground(look.row)
      }
      .foamList()
      .alwaysEditing()
      .navigationTitle(Text("Columns", bundle: #bundle))
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button {
            saved = ""
          } label: {
            Text("Reset", bundle: #bundle)
          }.disabled(saved.isEmpty)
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

  private func row(
    _ column: any PropertyInfo,
    _ icon: String,
    _ color: Color,
    _ what: Text,
    _ change: @escaping () -> Void
  ) -> some View {
    Button {
      withAnimation { change() }
    } label: {
      Label {
        Text(verbatim: column.label).foregroundStyle(.primary)
      } icon: {
        Image(systemName: icon).foregroundStyle(color)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityLabel(what)
  }
}

extension View {
  /// The handles to move a row are there at once. A Mac has no such mode: there
  /// a row is dragged.
  @ViewBuilder fileprivate func alwaysEditing() -> some View {
    #if os(iOS)
      environment(\.editMode, .constant(.active))
    #else
      self
    #endif
  }
}
