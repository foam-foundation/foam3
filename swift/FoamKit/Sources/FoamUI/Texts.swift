/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

// The text on screen for a value, a problem or an error.

extension PropertyInfo {
  /// The value as a person reads it, or nil when there is nothing to show. A
  /// reference is not here: its name is on the server. Nor is an amount of
  /// money, because the decimals of its currency are there.
  func text(in object: some FObject) -> String? {
    isReference || isUnitValue
      ? nil : known(object).flatMap { Self.text(for: $0, view) }
  }

  static func text(for value: Value, _ view: ViewSpec) -> String? {
    if view == .password { return nil }
    let shown: String? =
      switch value as Any {
      case let text as String: text
      case let value as any FoamEnum: value.label
      case let flag as Bool:
        flag
          ? String(localized: "Yes", bundle: #bundle)
          : String(localized: "No", bundle: #bundle)
      case let number as Int: number.formatted()
      case let number as Double: number.formatted()
      case let date as Date:
        view == .day
          ? date.formatted(.day)
          : date.formatted(date: .abbreviated, time: .shortened)
      case let texts as [String]: texts.formatted(.list(type: .and))
      case let numbers as [Double]:
        numbers.map { $0.formatted() }.formatted(.list(type: .and))
      case let nested as any NestedRecords: nested.names
      case let list as [JSON]: JSON.array(list).shownText
      case let json as JSON: json.shownText
      default: nil
      }
    return shown?.isEmpty == true ? nil : shown
  }
}

extension JSON {
  /// A value with no type of its own, such as a map, as a person can read it:
  /// `a: 1, b: two`. nil when there is nothing in it.
  var shownText: String? {
    let shown =
      switch self {
      case .array(let list):
        list.compactMap(\.shownText).joined(separator: ", ")
      case .object(let fields):
        fields.filter { $0.key != "class" }.sorted { $0.key < $1.key }
          .map { "\($0.key): \($0.value.shownText ?? "")" }.joined(
            separator: ", "
          )
      default: text
      }
    return shown.isEmpty ? nil : shown
  }
}

/// Shown in place of a value whose function fails: the default would look like
/// a value.
struct NotWorkedOut: View {
  var body: some View {
    Text("This could not be worked out.", bundle: #bundle).foregroundStyle(
      .secondary
    )
  }
}

extension FormatStyle where Self == Date.FormatStyle {
  /// A FOAM Date is noon in Greenwich, so that it is the same day for
  /// everybody.
  static var day: Date.FormatStyle {
    Date.FormatStyle(date: .abbreviated, time: .omitted, timeZone: .gmt)
  }
}

extension Invalid {
  var message: String { message { $0.formatted() } }

  /// - number: how a limit is written.
  func message(_ number: (Double) -> String) -> String {
    switch self {
    case .required: String(localized: "This is required.", bundle: #bundle)
    case .tooShort(let least):
      String(localized: "Use at least \(least) characters.", bundle: #bundle)
    case .tooLong(let most):
      String(localized: "Use at most \(most) characters.", bundle: #bundle)
    case .tooSmall(let least):
      String(
        localized: "This must be \(number(least)) or more.",
        bundle: #bundle
      )
    case .tooLarge(let most):
      String(
        localized: "This must be \(number(most)) or less.",
        bundle: #bundle
      )
    case .notAnEmail:
      String(localized: "This is not an email address.", bundle: #bundle)
    case .nested:
      String(localized: "Something in it is not right yet.", bundle: #bundle)
    case .message(let message): message
    }
  }
}

/// The row went away on the server while a person was changing it.
struct RowIsGone: Error {}

/// Somebody else changed the same fields while a person was changing them.
struct ChangedByOther: Error {
  struct Field {
    let label: String, value: String?

    @MainActor init(_ property: any PropertyInfo, in row: some FObject) {
      label = property.label
      if case .reference = property.view {
        value = String(localized: "a different one", bundle: #bundle)
      } else if property.isUnitValue {
        value = String(localized: "a different amount", bundle: #bundle)
      } else {
        value = property.text(in: row)
      }
    }
  }
  let fields: [Field]
}

extension RemoteException {
  var isSignedOut: Bool { name == "AuthenticationException" }
}

/// Signs in again from the place of the problem, when the problem is that the
/// session ended.
struct SignInButton: View {
  let problem: any Error
  @Environment(\.isAskingToSignIn) private var isAsking

  var body: some View {
    if let isAsking, (problem as? RemoteException)?.isSignedOut == true {
      Button {
        isAsking.wrappedValue = true
      } label: {
        Text("Sign in", bundle: #bundle).bold()
      }
    }
  }
}

/// Shown in place of a list or a page that could not be loaded.
struct ProblemPage: View {
  let problem: any Error
  let again: () -> Void

  var body: some View {
    ContentUnavailableView {
      Label {
        Text(verbatim: message(for: problem))
      } icon: {
        Image(
          systemName: problem is URLError
            ? "wifi.exclamationmark" : "exclamationmark.circle"
        )
      }
    } actions: {
      SignInButton(problem: problem).pageButton()
      TryAgainButton(action: again).pageButton()
    }
  }
}

struct TryAgainButton: View {
  let action: () -> Void
  var body: some View {
    Button(action: action) { Text("Try again", bundle: #bundle) }
  }
}

extension View {
  /// For a button alone on a page: without this it is only a small text, too
  /// low for a finger.
  func pageButton() -> some View { buttonStyle(.bordered).controlSize(.large) }
}

/// The connection broke after a new row was sent, and only the server knows its
/// id. So nobody here can tell whether it was saved.
struct AnswerLost: Error {}

/// The changes of this DAO can wait for a connection, but this new row cannot:
/// the server gives its id, or has to say whether the typed one is free.
struct NeedsConnection: Error {}

/// The server refused, or there was no connection from the start.
func isSurelyNotSaved(_ error: any Error) -> Bool {
  let nothingSent: [URLError.Code] = [
    .notConnectedToInternet, .dataNotAllowed, .internationalRoamingOff,
    .cannotFindHost, .dnsLookupFailed, .cannotConnectToHost
  ]
  return error is RemoteException
    || (error as? URLError).map { nothingSent.contains($0.code) } ?? false
}

extension ChangedByOther {
  /// What the other person wrote.
  var message: String {
    ([
      String(
        localized: "Somebody else changed this meanwhile. It is now:",
        bundle: #bundle
      )
    ] + fields.map { "\($0.label): \($0.value ?? "–")" }).joined(
      separator: "\n"
    )
  }
}

func message(for error: any Error) -> String {
  switch error {
  case is AnswerLost:
    String(
      localized:
        "The connection broke before the answer came. This may be saved already, so look in the list first.",
      bundle: #bundle
    )
  case is NeedsConnection:
    String(
      localized:
        "This can only be saved with a connection. Leave this page open, and save again when you have one.",
      bundle: #bundle
    )
  case is RowIsGone:
    String(localized: "This was deleted by somebody else.", bundle: #bundle)
  case let theirs as ChangedByOther:
    theirs.message + "\n"
      + String(
        localized: "Press Save to keep yours, or Cancel to keep theirs.",
        bundle: #bundle
      )
  case let refusal as RemoteException where refusal.isSignedOut:
    String(
      localized: "You were signed out. Sign in, and try again.",
      bundle: #bundle
    )
  case is CannotChange:
    String(localized: "This can be read, but not changed.", bundle: #bundle)
  case is UnreadableQuery:
    String(
      localized: "This app cannot work out which rows belong in this list.",
      bundle: #bundle
    )
  case is URLError:
    String(localized: "No connection to the server.", bundle: #bundle)
  case let refusal as RemoteException where !refusal.message.isEmpty:
    refusal.message
  case let refusal as RemoteException
  where refusal.name == "AuthorizationException":
    String(localized: "You may not do this.", bundle: #bundle)
  default:
    String(localized: "Something went wrong. Try again.", bundle: #bundle)
  }
}
