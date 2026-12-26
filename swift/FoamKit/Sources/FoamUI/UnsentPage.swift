/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

// What a person sees of the changes that the server does not have yet. foam3
// has no such screens.

/// "Not sent yet", under the name of a row that has an unsent change.
struct UnsentMark: View {
  let daoKey: String
  let key: String
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    if let change = names.unsent.change(of: key, in: daoKey) {
      UnsentLabel(isForPerson: change.waitsFor.isForPerson).font(.caption)
    }
  }
}

/// An open question looks different from a change that goes out by itself.
private struct UnsentLabel: View {
  let isForPerson: Bool

  var body: some View {
    HStack(alignment: .firstTextBaseline, spacing: 4) {
      Image(
        systemName: isForPerson
          ? "exclamationmark.arrow.circlepath" : "arrow.up.circle.dotted"
      )
      .foregroundStyle(isForPerson ? Color.orange : .secondary)
      .accessibilityHidden(true)
      // orange words on white are hard to read
      if isForPerson {
        Text("Needs your answer", bundle: #bundle)
      } else {
        Text("Not sent yet", bundle: #bundle).foregroundStyle(.secondary)
      }
    }
    // else the line under a row starts at these words
    .alignmentGuide(.listRowSeparatorLeading) { $0[.leading] }
  }
}

/// All changes that wait, for every DAO, with their reasons and what a person
/// can decide.
struct UnsentPage: View {
  @Environment(ReferenceNames.self) private var names
  @Environment(\.foamLook) private var look

  var body: some View {
    List {
      if let problem = names.unsent.signedOut {
        Section { SignedOut(problem: problem) }.listRowBackground(look.row)
      }
      ForEach(names.unsent.changes) { change in
        Section { UnsentRow(change: change) }.listRowBackground(look.row)
      }
    }
    .foamList()
    .overlay {
      if names.unsent.changes.isEmpty {
        ContentUnavailableView {
          Label {
            Text("Everything is sent", bundle: #bundle)
          } icon: {
            Image(systemName: "checkmark.circle")
          }
        }
      }
    }
    .navigationTitle(Text("Not sent yet", bundle: #bundle))
    .refreshable { await names.unsent.refresh() }
    .keepsInStep(names)
  }
}

/// Without this a person with a copy of the rows would never hear that the
/// session ended.
private struct SignedOut: View {
  let problem: RemoteException

  var body: some View {
    Text(
      "You were signed out. Sign in to send your changes.",
      bundle: #bundle
    )
    SignInButton(problem: problem)
  }
}

private struct UnsentRow: View {
  let change: UnsentChange
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    if let model = names.x.models[change.daoKey] {
      Self.title(model, change)
    } else {
      UnreadableTitle()
    }
    UnsentReason(change: change)
    DisputedValues(change: change)
    UnsentDecisions(change: change)
  }

  private static func title<Of: FObject>(_: Of.Type, _ change: UnsentChange)
    -> AnyView
  {
    guard let row = ChangedRow<Of>(change) else {
      return AnyView(UnreadableTitle())
    }
    return AnyView(UnsentTitle(name: row.name, whatChanged: row.whatChanged))
  }
}

private struct UnsentTitle: View {
  let name: String
  let whatChanged: String

  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      Text(verbatim: name).font(.headline)
      Text(verbatim: whatChanged).font(.subheadline)
        .foregroundStyle(.secondary)
    }
    .accessibilityElement(children: .combine)
  }
}

private struct UnreadableTitle: View {
  var body: some View {
    Text("A change from another version of this app", bundle: #bundle)
      .font(.headline)
  }
}

private struct UnsentReason: View {
  let change: UnsentChange

  var body: some View { Text(verbatim: change.message) }
}

/// Both values of each property that two people changed. They are one row of
/// the list: in rows of their own, the list takes the "Name" of one change for
/// that of another.
private struct DisputedValues: View {
  let change: UnsentChange
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    if !change.conflicts.isEmpty, let model = names.x.models[change.daoKey] {
      Self.values(model, change)
    }
  }

  private static func values<Of: FObject>(_: Of.Type, _ change: UnsentChange)
    -> AnyView
  {
    guard let row = ChangedRow<Of>(change), let theirs = row.theirs else {
      return AnyView(EmptyView())
    }
    return AnyView(
      VStack(alignment: .leading, spacing: 12) {
        ForEach(row.disputed) {
          DisputedValue(property: $0.property, mine: row.mine, theirs: theirs)
        }
      }
    )
  }
}

private struct DisputedValue<Of: FObject>: View {
  let property: any PropertyInfo
  /// nil when the person deleted the row.
  let mine: Of?
  let theirs: Of

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(verbatim: property.label).font(.caption).foregroundStyle(.secondary)
      if let mine {
        LabeledContent {
          ShownValue(property: property, object: mine)
        } label: {
          Text("Yours", bundle: #bundle)
        }
      }
      LabeledContent {
        ShownValue(property: property, object: theirs)
      } label: {
        Text("Theirs", bundle: #bundle)
      }
    }
    .accessibilityElement(children: .combine)
  }
}

/// The value as the page of the record shows it, or a word for nothing: beside
/// the other value, an empty place looks like a mistake.
private struct ShownValue<Of: FObject>: View {
  let property: any PropertyInfo
  let object: Of
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    if ReadRow.isShown(property, object, names.x) {
      PropertyText(property: property, object: object)
        .textSelection(.enabled)
    } else {
      Text("Empty", bundle: #bundle).foregroundStyle(.secondary)
    }
  }
}

/// The buttons for a change that waits, in one row of the list.
private struct UnsentDecisions: View {
  let change: UnsentChange
  /// The change is another one now. nil when the decision failed.
  var onDecide: (Decision?) async -> Void = { _ in }
  @State private var isBusy = false
  @State private var isAskingToGiveUp = false
  @State private var problem: (any Error)?
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      ViewThatFits(in: .horizontal) {
        HStack { buttons }
        VStack(alignment: .leading) { buttons }
      }
      if let problem {
        Text(verbatim: message(for: problem)).foregroundStyle(.red)
      }
    }
    .disabled(isBusy)
    .confirmationDialog(
      Text("Discard this change?", bundle: #bundle),
      isPresented: $isAskingToGiveUp,
      titleVisibility: .visible
    ) {
      Button(role: .destructive) {
        decide(.giveUp)
      } label: {
        Text(Decision.giveUp.label)
      }
    } message: {
      Text(change.whatIsLost)
    }
  }

  private var buttons: some View {
    ForEach(change.decisions) { decision in
      Button(role: decision == .giveUp ? .destructive : nil) {
        if decision == .giveUp {
          isAskingToGiveUp = true
        } else {
          decide(decision)
        }
      } label: {
        Text(decision.label)
      }
    }
    // without a border, a tap anywhere in the row presses all of them
    .pageButton()
  }

  private func decide(_ decision: Decision) {
    Task {
      isBusy = true
      defer { isBusy = false }
      do {
        try await decision.run(on: change, names.x)
        problem = nil
        await onDecide(decision)
      } catch {
        problem = error
        await onDecide(nil)
      }
    }
  }
}

extension UnsentChange {
  /// What it means to discard the change.
  var whatIsLost: LocalizedStringResource {
    if waitsFor == .REFUSAL {
      .init("The server refused it, so it is lost.", bundle: #bundle)
    } else if mayHaveArrived {
      .init(
        "It was sent, but no answer came. If the server got it, it stays there.",
        bundle: #bundle
      )
    } else {
      .init("The server never got it, so it is lost.", bundle: #bundle)
    }
  }

  /// Whether the person wants no such row any more. Then its page closes, and
  /// does not tell them that somebody deleted the row.
  func isWithoutRow(after decision: Decision) -> Bool {
    switch decision {
    case .giveUp: isNew
    case .takeTheirs: waitsFor == .REMOVED_ROW
    case .keepMine, .sendAgain: false
    }
  }
}

extension Decision {
  var label: LocalizedStringResource {
    switch self {
    case .keepMine: .init("Keep mine", bundle: #bundle)
    case .takeTheirs: .init("Take theirs", bundle: #bundle)
    case .sendAgain: .init("Send again", bundle: #bundle)
    case .giveUp: .init("Discard my change", bundle: #bundle)
    }
  }
}

/// The unsent change of a record, at the top of its page. A question can be
/// answered here.
struct UnsentSection: View {
  let daoKey: String
  let key: String
  let onDecide: () async -> Void
  @Environment(ReferenceNames.self) private var names
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    if let change = names.unsent.change(of: key, in: daoKey) {
      Section {
        UnsentLabel(isForPerson: change.waitsFor.isForPerson)
        UnsentReason(change: change)
        if change.waitsFor.isForPerson {
          DisputedValues(change: change)
          UnsentDecisions(change: change) { decision in
            await onDecide()
            if let decision, change.isWithoutRow(after: decision) { dismiss() }
          }
        }
      }
    }
  }
}

/// How many changes wait, over a list, and the way to their page.
private struct UnsentBar: View {
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    let count = names.unsent.changes.count, questions = names.unsent.questions
    if count > 0 {
      NavigationLink {
        UnsentPage().environment(names)
      } label: {
        HStack {
          Label {
            if names.unsent.signedOut != nil {
              Text("Sign in to send your changes", bundle: #bundle)
            } else if questions > 0 {
              Text("\(questions) changes need your answer", bundle: #bundle)
            } else {
              Text("\(count) changes are not sent yet", bundle: #bundle)
            }
          } icon: {
            Image(
              systemName: questions > 0
                ? "exclamationmark.arrow.circlepath"
                : "arrow.up.circle.dotted"
            )
            .foregroundStyle(questions > 0 ? Color.orange : .secondary)
          }
          Spacer()
          Image(systemName: "chevron.forward").foregroundStyle(.secondary)
            .accessibilityHidden(true)
        }
        .font(.subheadline)
        .padding(.horizontal)
        .frame(minHeight: 44)
        .contentShape(.rect)
      }
      .buttonStyle(.plain)
      // by default it goes up to the top of the screen, over the title
      .background(.bar, ignoresSafeAreaEdges: .horizontal)
    }
  }
}

extension View {
  /// The bar with the unsent changes, over a list.
  func unsentBar() -> some View {
    safeAreaInset(edge: .top, spacing: 0) { UnsentBar() }
  }

  func keepsInStep(_ names: ReferenceNames) -> some View {
    modifier(KeepsInStep(names: names))
  }
}

/// Sends what waits and fills the copies on the phone when a screen opens, and
/// reads the copies again when the person comes back to the app or signs in. An
/// app does nothing for it.
private struct KeepsInStep: ViewModifier {
  let names: ReferenceNames
  @Environment(\.scenePhase) private var phase
  @Environment(\.isAskingToSignIn) private var isAskingToSignIn

  func body(content: Content) -> some View {
    content
      .task { await names.open() }
      .onChange(of: phase) { old, new in
        if new == .active, old != .active { refresh() }
      }
      .onChange(of: isAskingToSignIn?.wrappedValue) { _, isAsking in
        if isAsking == false { refresh() }
      }
  }

  private func refresh() { Task { await names.unsent.refresh() } }
}
