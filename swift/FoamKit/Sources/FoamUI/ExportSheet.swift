/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// The folder for the files of an export while a person sends them somewhere.
public enum ExportedFiles {
  static let folder = URL.temporaryDirectory.appending(path: "Export")

  /// Deletes the files. The next export calls it, and the app calls it when a
  /// person signs out.
  public static func clear() { try? FileManager.default.removeItem(at: folder) }
}

/// The rows of a list as files, for the share sheet of the device.
struct RowExport {
  let count: Int
  let csv: URL
  let json: URL

  /// All rows that match the query of the list, not only those on screen.
  init<Of: FObject>(
    _ list: DAOList<Of>,
    columns: [any PropertyInfo],
    title: String,
    names: ReferenceNames
  ) async throws {
    let rows = try await list.filteredDAO().select()
    // a later import finds the row of a line by its id
    let columns =
      columns
      + (columns.contains { $0.name == "id" }
        ? [] : [Of.idInfo].compactMap(\.self))
    let known = try await names.all(
      Set(rows.flatMap { row in columns.compactMap { $0.target(in: row) } })
    )
    let folder = ExportedFiles.folder
    ExportedFiles.clear()
    try FileManager.default.createDirectory(
      at: folder,
      withIntermediateDirectories: true
    )
    let name = title.components(separatedBy: CharacterSet(charactersIn: "/:\\"))
      .joined(separator: "-")
    count = rows.count
    csv = folder.appending(path: name + ".csv")
    json = folder.appending(path: name + ".json")
    try Data(
      CSV.text(
        [columns.map { Of.column($0) }]
          + rows.map { row in columns.map { $0.cell(in: row, known) } }
      ).utf8
    ).write(to: csv)
    try rows.json.data.write(to: json)
  }
}

struct ExportSheet<Of: FObject>: View {
  let list: DAOList<Of>
  let columns: [any PropertyInfo]
  let title: String
  @State private var made: RowExport?
  @State private var problem: (any Error)?
  @Environment(ReferenceNames.self) private var names
  @Environment(\.dismiss) private var dismiss
  @Environment(\.foamLook) private var look

  var body: some View {
    NavigationStack {
      Form {
        if let made {
          Section {
            Group {
              ShareLink(item: made.csv) {
                choice(
                  Text("Spreadsheet (CSV)", bundle: #bundle),
                  Text("The columns that you see", bundle: #bundle),
                  "tablecells"
                )
              }
              ShareLink(item: made.json) {
                choice(
                  Text("JSON", bundle: #bundle),
                  Text("Every field, for another program", bundle: #bundle),
                  "curlybraces"
                )
              }
            }
            .listRowBackground(look.row)
          } header: {
            Text("^[\(made.count) row](inflect: true)", bundle: #bundle)
          }
        }
      }
      .formStyle(.grouped)
      .foamList()
      .overlay {
        if let problem {
          ProblemPage(problem: problem) { Task { await make() } }
        } else if made == nil {
          ProgressView()
        }
      }
      .navigationTitle(Text("Export", bundle: #bundle))
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button {
            dismiss()
          } label: {
            Text("Done", bundle: #bundle)
          }
        }
      }
    }
    .task { await make() }
  }

  private func choice(_ name: Text, _ what: Text, _ icon: String) -> some View {
    Label {
      VStack(alignment: .leading, spacing: 2) {
        name.foregroundStyle(.primary)
        what.font(.subheadline).foregroundStyle(.secondary)
      }
    } icon: {
      Image(systemName: icon)
    }
  }

  private func make() async {
    do {
      problem = nil
      made = try await RowExport(
        list,
        columns: columns,
        title: title,
        names: names
      )
    } catch is CancellationError {} catch { problem = error }
  }
}
