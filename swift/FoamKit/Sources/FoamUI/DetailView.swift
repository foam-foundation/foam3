/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// One record, to read and to change (foam3's DetailView).
struct DetailView<Of: FObject>: View {
  @State var record: Record<Of>
  let daoKey: String
  let onChange: () -> Void
  @State private var isAskingToDelete = false
  @Environment(\.dismiss) private var dismiss
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    SectionedForm(record: record, onChange: saved) {
      if record.mode == .VIEW {
        ForEach(Of.relationships, id: \.name) {
          RelatedRows(relationship: $0, row: record.data, x: record.x)
        }
      }
    }
    .navigationTitle(Text(verbatim: record.data.toSummary()))
    .navigationBarBackButtonHidden(record.mode == .EDIT)
    .task { await record.load() }
    .task { await record.follow() }
    // what changed while the person was typing shows after that
    .task(id: record.isSettled) { await record.readAgain() }
    .keepsInStep(names.unsent)
    .toolbar { if record.mode == .EDIT { editing } else { reading } }
    .confirmationDialog(
      Text("Delete “\(record.data.toSummary())”?", bundle: #bundle),
      isPresented: $isAskingToDelete,
      titleVisibility: .visible
    ) {
      Button(role: .destructive) {
        delete()
      } label: {
        Text("Delete", bundle: #bundle)
      }
    }
  }

  @ToolbarContentBuilder private var reading: some ToolbarContent {
    if record.canUpdate {
      ToolbarItem(placement: .primaryAction) {
        Button {
          record.edit()
        } label: {
          Text("Edit", bundle: #bundle)
        }
      }
    }
    if record.canRemove {
      ToolbarItem(placement: .secondaryAction) {
        Button(role: .destructive) {
          isAskingToDelete = true
        } label: {
          Label {
            Text("Delete", bundle: #bundle)
          } icon: {
            Image(systemName: "trash")
          }
        }
      }
    }
  }

  @ToolbarContentBuilder private var editing: some ToolbarContent {
    CancelItem(record: record) { record.cancel() }
    SaveItem(record: record, onSaved: saved)
  }

  private func saved() {
    names.set(record.data, in: daoKey)
    onChange()
  }

  private func delete() {
    Task {
      if await record.remove() {
        onChange()
        dismiss()
      }
    }
  }
}

/// A new record in a sheet (foam3's CreateView).
struct CreateView<Of: FObject>: View {
  @State var record: Record<Of>
  let daoKey: String
  /// The title of the menu; "" for the name of the model.
  var title = ""
  /// The DAO has the row, or can have it: a person can also leave a row without
  /// its link, or before its answer came.
  let onSave: (Of) -> Void
  @Environment(\.dismiss) private var dismiss
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    NavigationStack {
      SectionedForm(record: record) {}
        .navigationTitle(
          title.isEmpty
            ? Text("New \(Of.classInfo.label)", bundle: #bundle)
            : Text(verbatim: title)
        )
        .toolbar {
          CancelItem(record: record, onCancel: close)
          SaveItem(record: record, onSaved: close)
        }
    }
    .interactiveDismissDisabled(record.isUnsaved)
  }

  private func close() {
    if record.mode != .CREATE { names.set(record.data, in: daoKey) }
    if record.mode != .CREATE || record.mayBeSaved { onSave(record.data) }
    dismiss()
  }
}

/// The sections of a model with their properties. A row of a DAO also has its
/// buttons, and the message of a save that was refused.
struct SectionedForm<Of: FObject, More: View>: View {
  @Bindable private var draft: Draft<Of>
  /// nil for a nested record.
  private let record: Record<Of>?
  /// An action of the model saved the row.
  private let onChange: () -> Void
  /// What is shown under the record's own sections.
  private let more: More
  @Environment(ReferenceNames.self) private var names
  @Environment(\.foamLook) private var look

  init(
    record: Record<Of>,
    onChange: @escaping () -> Void = {},
    @ViewBuilder more: () -> More
  ) {
    (draft, self.record, self.onChange) = (record, record, onChange)
    self.more = more()
  }

  init(nested: Draft<Of>, @ViewBuilder more: () -> More) {
    (draft, record, onChange) = (nested, nil, {})
    self.more = more()
  }

  var body: some View {
    ScrollViewReader { page in
      form.onChange(of: record?.refusal == nil) { _, isFine in
        // Save is in the toolbar, so the person may be far below the error. The
        // page scrolls after the row of the error exists.
        if !isFine {
          Task { withAnimation { page.scrollTo(Self.refusal, anchor: .top) } }
        }
      }
    }
  }

  private static var refusal: String { "refusal" }

  private var form: some View {
    Form {
      Group {
        if let refusal = record?.refusal {
          Label {
            VStack(alignment: .leading) {
              if let record, record.isUnlinked { record.unlinked }
              Text(verbatim: message(for: refusal))
            }
          } icon: {
            Image(systemName: "exclamationmark.circle")
          }.foregroundStyle(.red).id(Self.refusal)
          SignInButton(problem: refusal)
        }
        if let record, record.mode == .VIEW {
          UnsentSection(daoKey: record.daoKey, key: record.data.key) {
            await record.load()
            onChange()
          }
        }
        ForEach(draft.sections, id: \.offset) { _, section in
          let shown = section.properties.filter(isShown),
            actions =
              record?.mode == .VIEW
              ? section.actions.filter { $0.isAvailable.allows(draft.data) }
              : []
          if !shown.isEmpty || !actions.isEmpty {
            Section {
              ForEach(shown, id: \.name) {
                PropertyRow(property: $0, draft: draft)
              }
              if let record {
                ForEach(actions, id: \.name) {
                  ActionButton(action: $0, record: record, onChange: onChange)
                }
              }
            } header: {
              if !section.title.isEmpty { Text(verbatim: section.title) }
            }
          }
        }
        more
      }
      .listRowBackground(look.row)
    }
    .formStyle(.grouped)
    .disabled(record?.isBusy == true)
    .foamList()
    // a pushed page takes its environment from the stack, not from this form
    .navigationDestination(item: $draft.opened) { $0.view.environment(names) }
  }

  /// While a person types, only what they can change is there, and what is
  /// DISABLED. While they read, only what has a value.
  private func isShown(_ property: any PropertyInfo) -> Bool {
    switch draft.visibility(of: property) {
    case .HIDDEN: false
    case .RW: names.x.has(property)
    case .DISABLED: ReadRow.isShown(property, draft.draft, names.x)
    case .RO:
      draft.mode == .VIEW && ReadRow.isShown(property, draft.data, names.x)
    }
  }
}

/// A button of the model. It asks for a confirmation where the model requires
/// one.
private struct ActionButton<Of: FObject>: View {
  let action: Action<Of>
  let record: Record<Of>
  let onChange: () -> Void
  @State private var isAsking = false

  var body: some View {
    Button(action.label) {
      if action.confirmation.isRequired(for: record.data) {
        isAsking = true
      } else {
        run()
      }
    }
    .disabled(!action.isEnabled.allows(record.data))
    .confirmationDialog(
      Text(
        "\(action.label) “\(record.data.toSummary())”?",
        bundle: #bundle,
        comment:
          "An action and the name of the record, such as Archive “Barn rules”?"
      ),
      isPresented: $isAsking,
      titleVisibility: .visible
    ) {
      Button(action.label, action: run)
    }
  }

  private func run() { Task { if await record.run(action) { onChange() } } }
}

extension Record {
  fileprivate var unlinked: Text {
    Text(
      "“\(data.toSummary())” is saved, but its link to the record that you came from may be missing. Save again to add the link.",
      bundle: #bundle
    )
  }
}

private struct CancelItem<Of: FObject>: ToolbarContent {
  let record: Record<Of>
  let onCancel: () -> Void
  @State private var isAsking = false

  var body: some ToolbarContent {
    ToolbarItem(placement: .cancellationAction) {
      Button {
        if record.isUnsaved { isAsking = true } else { onCancel() }
      } label: {
        Text("Cancel", bundle: #bundle)
      }
      .disabled(record.isBusy)
      .confirmationDialog(
        question,
        isPresented: $isAsking,
        titleVisibility: .visible
      ) {
        Button(role: .destructive, action: onCancel) {
          isOnServer
            ? Text("Close anyway", bundle: #bundle)
            : Text("Discard changes", bundle: #bundle)
        }
      } message: {
        if record.isUnlinked, record.isDirty {
          Text("What you changed after that is not saved.", bundle: #bundle)
        }
      }
    }
  }

  /// The server has the row, or can have it.
  private var isOnServer: Bool { record.isUnlinked || record.mayBeSaved }
  private var question: Text {
    if record.isUnlinked {
      record.unlinked
    } else if record.mayBeSaved {
      Text(
        "This may be saved already, because the connection broke before the answer came. Look in the list before you make it again.",
        bundle: #bundle
      )
    } else {
      Text("Discard changes?", bundle: #bundle)
    }
  }
}

private struct SaveItem<Of: FObject>: ToolbarContent {
  let record: Record<Of>
  let onSaved: () -> Void

  var body: some ToolbarContent {
    ToolbarItem(placement: .confirmationAction) {
      if record.isBusy {
        ProgressView()
      } else {
        Button {
          Task { if await record.save() { onSaved() } }
        } label: {
          Text("Save", bundle: #bundle)
        }.disabled(!record.canSave)
      }
    }
  }
}
