/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI
import UniformTypeIdentifiers

/// What opens over a list.
enum ListSheet: Identifiable {
  case create, filter, columns, export
  case `import`(RowFile)

  var id: String {
    switch self {
    case .create: "create"
    case .filter: "filter"
    case .columns: "columns"
    case .export: "export"
    case .import: "import"
    }
  }
}

/// The buttons over a list. What a person needs less often is in the “…” menu.
struct ListTools<Of: FObject>: ToolbarContent {
  let list: DAOList<Of>
  /// The label of the class, such as "Gate".
  let name: String
  let canCreate: Bool
  let allows: Set<Permission>
  @Binding var sheet: ListSheet?
  @State private var isPicking = false
  @State private var isUnreadable = false

  var body: some ToolbarContent {
    ToolbarItem(placement: .primaryAction) { filter }
    if canCreate {
      ToolbarItem(placement: .primaryAction) {
        Button {
          sheet = .create
        } label: {
          Label {
            Text("New \(name)", bundle: #bundle)
          } icon: {
            Image(systemName: "plus")
          }
        }
      }
    }
    ToolbarItemGroup(placement: .secondaryAction) {
      Button {
        sheet = .columns
      } label: {
        Label {
          Text("Columns", bundle: #bundle)
        } icon: {
          Image(systemName: "rectangle.split.3x1")
        }
      }
      if allows.contains(.export) {
        Button {
          sheet = .export
        } label: {
          Label {
            Text("Export", bundle: #bundle)
          } icon: {
            Image(systemName: "square.and.arrow.up")
          }
        }
      }
      if canCreate, allows.contains(.import) {
        Button {
          isPicking = true
        } label: {
          Label {
            Text("Import", bundle: #bundle)
          } icon: {
            Image(systemName: "square.and.arrow.down")
          }
        }
      }
    }
  }

  private var filter: some View {
    let count = list.query.filters.count
    return Button {
      sheet = .filter
    } label: {
      Label {
        Text("Filters", bundle: #bundle)
      } icon: {
        Image(
          systemName: count == 0
            ? "line.3.horizontal.decrease.circle"
            : "line.3.horizontal.decrease.circle.fill"
        )
      }
    }
    .accessibilityValue(
      count == 0
        ? Text(verbatim: "")
        : Text(
          "\(count) on",
          bundle: #bundle,
          comment: "How many filters are on"
        )
    )
    // the “…” menu closes as soon as it is used, so what it opens is attached
    // here
    .fileImporter(
      isPresented: $isPicking,
      allowedContentTypes: [
        .commaSeparatedText, .tabSeparatedText, .plainText, .json
      ]
    ) { picked in
      guard case .success(let url) = picked else { return }
      if let file = RowFile(url) {
        sheet = .import(file)
      } else {
        isUnreadable = true
      }
    }
    .alert(
      Text("This file cannot be read.", bundle: #bundle),
      isPresented: $isUnreadable
    ) {}
  }
}
