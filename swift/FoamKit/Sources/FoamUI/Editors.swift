/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

/// A value type that has its own edit field. A type without one is read-only.
nonisolated protocol EditableValue: FoamValue {
  associatedtype Editor: View
  @MainActor static func editor(
    _ property: any PropertyInfo,
    _ value: Binding<Self>
  ) -> Editor
}

nonisolated extension String: EditableValue {
  @MainActor static func editor(
    _ property: any PropertyInfo,
    _ value: Binding<String>
  ) -> some View { TextEditorField(property: property, text: value) }
}

nonisolated extension Bool: EditableValue {
  @MainActor static func editor(
    _ property: any PropertyInfo,
    _ value: Binding<Bool>
  ) -> some View { Toggle(property.label, isOn: value) }
}

nonisolated extension Int: EditableValue {
  @MainActor static func editor(
    _ property: any PropertyInfo,
    _ value: Binding<Int>
  ) -> some View {
    NumberField(property: property, value: value) {
      try? Int($0, format: .number)
    }
  }
}

nonisolated extension Double: EditableValue {
  @MainActor static func editor(
    _ property: any PropertyInfo,
    _ value: Binding<Double>
  ) -> some View {
    NumberField(property: property, value: value) {
      try? Double($0, format: .number)
    }
  }
}

nonisolated extension Optional: EditableValue where Wrapped == Date {
  @MainActor static func editor(
    _ property: any PropertyInfo,
    _ value: Binding<Date?>
  ) -> some View {
    DateField(label: property.label, isDay: property.view == .day, date: value)
  }
}

nonisolated extension Array: EditableValue where Element == String {
  @MainActor static func editor(
    _ property: any PropertyInfo,
    _ value: Binding<[String]>
  ) -> some View { LinesField(property: property, lines: value) }
}

private struct TextEditorField: View {
  let property: any PropertyInfo
  @Binding var text: String

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      FieldLabel(property: property)
      field.textFieldStyle(.plain).labelsHidden().accessibilityLabel(
        property.label
      )
    }
  }

  @ViewBuilder private var field: some View {
    switch property.view {
    case .password:
      SecureField(property.label, text: $text, prompt: Text(verbatim: ""))
    case .textArea(let rows):
      TextField(
        property.label,
        text: $text,
        prompt: Text(verbatim: ""),
        axis: .vertical
      ).lineLimit(rows...12)
    case .email: line.typing(.email)
    case .phone: line.typing(.phone)
    case .url: line.typing(.url)
    default: line
    }
  }

  private var line: some View {
    TextField(property.label, text: $text, prompt: Text(verbatim: ""))
  }
}

/// The text of a number field.
enum NumberText {
  static func text(for value: some Numeric) -> String {
    value == .zero
      ? ""
      : (value as? Double)?.formatted(.number.grouping(.never))
        ?? (value as? Int)?.formatted(.number.grouping(.never)) ?? ""
  }

  /// The value once the field has this text; nil when the text is no number.
  /// The text of a value can have fewer digits than the value, so that text is
  /// not read back: only what a person typed changes a number.
  static func value<Value: Numeric>(
    of text: String,
    over value: Value,
    read: (String) -> Value?
  ) -> Value? {
    if text == Self.text(for: value) { return value }
    // a person types the minus first
    return text.isEmpty || text == "-" ? .zero : read(text)
  }
}

/// The digits as they are typed. The value follows them at once, so that Save
/// has what is on screen.
private struct NumberField<Value: FoamValue & Numeric>: View {
  let property: any PropertyInfo
  @Binding var value: Value
  let read: (String) -> Value?
  @State private var text = ""

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      FieldLabel(property: property)
      TextField(property.label, text: $text, prompt: Text(verbatim: "0"))
        .typing(.number).textFieldStyle(.plain).labelsHidden()
        .accessibilityLabel(property.label)
    }
    .onAppear { text = NumberText.text(for: value) }
    .onChange(of: text) {
      if let typed = NumberText.value(of: text, over: value, read: read) {
        value = typed
      } else {
        text = NumberText.text(for: value)
      }
    }
  }
}

struct DateField: View {
  let label: String
  let isDay: Bool
  @Binding var date: Date?

  var body: some View {
    if let set = Binding($date) {
      HStack {
        DatePicker(
          label,
          selection: set,
          displayedComponents: isDay ? .date : [.date, .hourAndMinute]
        )
        .environment(\.timeZone, isDay ? .gmt : .current)
        Button {
          date = nil
        } label: {
          Label {
            Text("Clear", bundle: #bundle)
          } icon: {
            Image(systemName: "xmark.circle.fill")
          }
        }
        .labelStyle(.iconOnly).buttonStyle(.borderless).foregroundStyle(
          .secondary
        )
      }
    } else {
      LabeledContent(label) {
        Button {
          date = isDay ? Self.noon(.now) : .now
        } label: {
          Text("Set a date", bundle: #bundle)
        }.buttonStyle(.borderless)
      }
    }
  }

  /// Today here, as FOAM has a day: noon in Greenwich.
  private static func noon(_ date: Date) -> Date? {
    var greenwich = Calendar(identifier: .gregorian)
    greenwich.timeZone = .gmt
    var day = Calendar.current.dateComponents([.year, .month, .day], from: date)
    day.hour = 12
    return greenwich.date(from: day)
  }
}

/// A list of texts, one on each line.
private struct LinesField: View {
  let property: any PropertyInfo
  @Binding var lines: [String]
  @State private var text = ""

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      FieldLabel(property: property)
      TextField(
        property.label,
        text: $text,
        prompt: Text("One on each line", bundle: #bundle),
        axis: .vertical
      )
      .lineLimit(2...12).textFieldStyle(.plain).labelsHidden()
      .accessibilityLabel(property.label)
    }
    .onAppear { text = lines.joined(separator: "\n") }
    // the text is also set when the field appears, and that changes nothing
    .onChange(of: text) {
      if text != lines.joined(separator: "\n") {
        lines = text.split(separator: "\n").map {
          $0.trimmingCharacters(in: .whitespaces)
        }.filter { !$0.isEmpty }
      }
    }
  }
}

enum Typing { case email, phone, url, number }

extension View {
  /// The keyboard for what is typed. A Mac has only one.
  func typing(_ kind: Typing) -> some View {
    #if os(iOS)
      let keyboard: UIKeyboardType =
        switch kind {
        case .email: .emailAddress;
        case .phone: .phonePad;
        case .url: .URL;
        case .number: .numbersAndPunctuation
        }
      return keyboardType(keyboard).textInputAutocapitalization(.never)
        .autocorrectionDisabled()
    #else
      return autocorrectionDisabled()
    #endif
  }
}
