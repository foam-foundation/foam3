/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import SwiftUI

// An amount of money (foam3's foam.lang.UnitValue): a whole number of the
// smallest part of a currency. The row of the currency in the currencyDAO says
// how many of its digits are decimals, so 1200 is $12.00 and ¥1200. Without
// such a row the number is shown as it is stored, as on the web.

extension PropertyInfo {
  var isUnitValue: Bool { if case .unitValue = view { true } else { false } }

  /// The property that has the unit of this amount.
  func unitProperty<Of: FObject>(in _: Of.Type) -> (any PropertyInfo)? {
    guard case .unitValue(let name) = view else { return nil }
    return Of.properties.first { $0.name == name }
  }

  /// The id of the currency of this amount; "" for a row that has none.
  func unit<Of: FObject>(in row: Of) -> String {
    unitProperty(in: Of.self)?.inFile(row).text ?? ""
  }

  private func inFile(_ row: some FObject) -> JSON { get(row).json }
}

extension Currency {
  /// 1200 as "$12.00", as foam3's Currency.format: the symbol of the row stands
  /// where the device knows only the code.
  func format(_ amount: Int, _ locale: Locale = .current) -> String {
    let number = UnitText.number(amount, precision)
    // the device knows only codes of three letters
    guard id.wholeMatch(of: /[A-Za-z]{3}/) != nil else {
      let digits = number.formatted(
        .number.precision(.fractionLength(precision)).locale(locale)
      )
      return "\(digits) \(symbol.isEmpty ? id : symbol)"
    }
    let shown = number.formatted(
      .currency(code: id).precision(.fractionLength(precision))
        .sign(strategy: .accounting).locale(locale).attributed
    )
    return shown.runs.map { run in
      let part = String(shown[run.range].characters)
      return run.numberSymbol == .currency && part == id && !symbol.isEmpty
        ? symbol : part
    }.joined()
  }
}

/// The text of an amount in a field and in a cell. It never goes through a
/// Double, so an amount is what its text says. `precision` is the number of
/// decimals of the currency, and 0 where the currency is not known.
enum UnitText {
  nonisolated static func number(_ amount: Int, _ precision: Int) -> Decimal {
    Decimal(
      sign: amount < 0 ? .minus : .plus,
      exponent: -precision,
      significand: Decimal(amount.magnitude)
    )
  }

  static func text(
    for amount: Int,
    _ precision: Int,
    _ locale: Locale = .current
  ) -> String {
    amount == 0
      ? ""
      : number(amount, precision).formatted(
        .number.grouping(.never).precision(.fractionLength(precision))
          .locale(locale)
      )
  }

  /// The amount once a field has this text; nil when the text is no amount of
  /// this currency, such as one with a third decimal.
  static func amount(
    of text: String,
    _ precision: Int,
    _ locale: Locale = .current
  ) -> Int? {
    var typed = text.digitsAsASCII.trimmed
    let isNegative = typed.first.map("-\u{2212}".contains) ?? false
    if isNegative { typed.removeFirst() }
    // a person types the digits after the point last
    let point = locale.decimalSeparator ?? "."
    if typed.hasPrefix(point) { typed = "0" + typed }
    if typed.hasSuffix(point) { typed.removeLast(point.count) }
    if typed.isEmpty { return 0 }
    guard !typed.contains("-"),
      let number = CellNumber.localized(typed, locale)
    else { return nil }
    return minorAmount((isNegative ? "-" : "") + number, precision)
  }

  /// As foam3's Currency.formatPrecision writes it: a point, and no other mark.
  static func cell(_ amount: Int, _ precision: Int) -> String {
    let digits = String(amount.magnitude),
      padded =
        String(repeating: "0", count: max(0, precision + 1 - digits.count))
        + digits
    let text =
      (amount < 0 ? "-" : "") + padded.dropLast(precision)
      + (precision > 0 ? "." : "") + padded.suffix(precision)
    return CellNumber.withOneMeaning(text)
  }

  static func amount(
    ofCell text: String,
    _ precision: Int,
    _ locale: Locale = .current
  ) -> Int? {
    text.isEmpty
      ? 0
      : CellNumber.plain(text, locale).flatMap { minorAmount($0, precision) }
  }

  /// "12.5" as 1250.
  private static func minorAmount(_ number: String, _ precision: Int) -> Int? {
    let parts = number.split(separator: "."),
      decimals = parts.count > 1 ? parts[1] : ""
    guard decimals.dropFirst(precision).allSatisfy({ $0 == "0" }) else {
      return nil
    }
    let kept = decimals.prefix(precision)
    return Int(
      parts[0] + kept + String(repeating: "0", count: precision - kept.count)
    )
  }
}

extension String {
  /// A keyboard can write other digits, and a mark for the direction of the
  /// text before a minus.
  fileprivate var digitsAsASCII: String {
    String(
      compactMap { letter -> Character? in
        guard let scalar = letter.unicodeScalars.first else { return nil }
        if scalar.properties.isBidiControl { return nil }
        guard scalar.properties.numericType == .decimal else { return letter }
        return letter.wholeNumberValue.flatMap { String($0).first }
      }
    )
  }
}

/// The currencies of the amounts on the screen, each read once.
@Observable
final class Currencies {
  enum Answer: Equatable {
    /// No answer yet: nobody knows what the number means.
    case none, failed
    /// nil: the row has no currency, or the server knows none with that id.
    case currency(Currency?)
  }

  private let dao: any DAO<Currency>
  private var answers: [String: Answer] = [:]
  @ObservationIgnored private var reads: [String: Task<Currency?, any Error>] =
    [:]

  init(x: Context) { dao = x.kept.dao("currencyDAO") }

  /// Reads the currencies of the rows that the phone has a copy of, so that a
  /// person can also read their amounts with no connection.
  func fill(for x: Context) async {
    for (daoKey, model) in x.models { await fill(for: model, daoKey, x) }
  }

  private func fill<Of: FObject>(
    for _: Of.Type,
    _ daoKey: String,
    _ x: Context
  ) async {
    let dao: any DAO<Of> = x.dao(daoKey),
      amounts = Of.properties.filter(\.isUnitValue)
    guard dao.traits.contains(.cache), !amounts.isEmpty,
      let rows = try? await dao.select()
    else { return }
    let units = rows.flatMap { row in amounts.map { $0.unit(in: row) } }
    for id in Set(units) { await want(id) }
  }

  subscript(id: String) -> Answer {
    id.isEmpty ? .currency(nil) : answers[id] ?? .none
  }

  /// nil when there is no such currency. It throws when the server gave no
  /// answer: the amount is then not known, and not a number without a currency.
  @discardableResult
  func find(_ id: String) async throws -> Currency? {
    if case .currency(let known) = self[id] { return known }
    return try await read(id)
  }

  func want(_ id: String) async { _ = try? await find(id) }

  /// For a person who pulls to refresh. The old answers stay until then.
  func readAgain() async {
    for id in answers.keys { _ = try? await read(id) }
  }

  private func read(_ id: String) async throws -> Currency? {
    // a task of its own: the row that asked first can go away, and the others
    // wait for the same answer
    let read = reads[id] ?? Task { [dao] in try await dao.find(id) }
    reads[id] = read
    defer { reads[id] = nil }
    do {
      let currency = try await read.value
      answers[id] = .currency(currency)
      return currency
    } catch {
      if case .currency = self[id] {} else { answers[id] = .failed }
      throw error
    }
  }

  /// The decimals of an amount, for a file; nil for any other property.
  func precision(of property: any PropertyInfo, in row: some FObject)
    async throws -> Int?
  {
    property.isUnitValue
      ? try await find(property.unit(in: row))?.precision ?? 0 : nil
  }

  /// A limit of an amount is a number of the smallest unit, as the amount is.
  func message(
    for problem: Invalid,
    of property: any PropertyInfo,
    in row: some FObject
  ) -> String {
    guard property.isUnitValue,
      case .currency(let currency?) = self[property.unit(in: row)]
    else { return problem.message }
    return problem.message { limit in
      Int(exactly: limit).map { currency.format($0) } ?? limit.formatted()
    }
  }
}

/// An amount as a person reads it (foam3's UnitValue.unitPropValueToString).
struct UnitValueText: View {
  let amount: Int
  let unit: String
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    Group {
      switch names.currencies[unit] {
      case .none: Text(verbatim: " ")
      case .failed: NotWorkedOut()
      case .currency(let currency):
        Text(verbatim: currency?.format(amount) ?? amount.formatted())
      }
    }
    .task(id: unit) { await names.currencies.want(unit) }
  }
}

/// The field for an amount (foam3's CurrencyInputView). It opens when the
/// currency is known, because only then a person can see what they change.
struct UnitValueField: View {
  let property: any PropertyInfo
  let unit: String
  @Binding var amount: Int
  @Environment(ReferenceNames.self) private var names

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      FieldLabel(property: property)
      if case .currency(let currency) = names.currencies[unit] {
        AmountField(
          label: property.label,
          currency: currency,
          amount: $amount
        )
        // the same number is another amount in another currency
        .id(currency)
      } else {
        UnitValueText(amount: amount, unit: unit)
      }
    }
    .task(id: unit) { await names.currencies.want(unit) }
  }
}

private struct AmountField: View {
  let label: String
  let currency: Currency?
  @Binding var amount: Int
  @State private var text = ""

  var body: some View {
    HStack(alignment: .firstTextBaseline) {
      TextField(label, text: $text, prompt: Text(verbatim: "0"))
        .typing(.number).textFieldStyle(.plain).labelsHidden()
        .accessibilityLabel(label).accessibilityHint(currency?.id ?? "")
      if let currency {
        Text(verbatim: currency.id).foregroundStyle(.secondary)
          .accessibilityHidden(true)
      }
    }
    .onAppear { show() }
    .onChange(of: text) {
      if let typed = UnitText.amount(of: text, precision) {
        amount = typed
      } else {
        show()
      }
    }
    // a save that met the change of somebody else writes here too
    .onChange(of: amount) {
      if UnitText.amount(of: text, precision) != amount { show() }
    }
  }

  private var precision: Int { currency?.precision ?? 0 }
  private func show() { text = UnitText.text(for: amount, precision) }
}
