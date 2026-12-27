/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import FarmModel
import Foam
import Foundation
import Testing
@testable import FoamUI

/// An amount of money: on the screen, in a field and in a file. FoamUI and the
/// test models both have foam3's Currency, as an app can.
struct UnitValueTests {
  private let box = MemoryBox([
    "currencyDAO": [
      ("CAD", 2, "$"), ("JPY", 0, "¥"), ("JOD", 3, "JD"), ("HAY", 1, "bales"),
      ("OATS", 1, "")
    ].map { row in
      FarmModel.Currency {
        ($0.id, $0.precision, $0.symbol) = row
      }
    },
    "billDAO": [
      bill("a", 1250, "CAD"), bill("b", 1250, "JPY"), bill("c", 1250, "JOD"),
      bill("d", 1250, ""), bill("e", -5, "CAD"), bill("f", 1250, "XXX")
    ]
  ])
  private var x: Context { Context(box: box, models: Context.served) }
  private let canada = Locale(identifier: "en_CA"),
    germany = Locale(identifier: "de_DE")

  private static func bill(_ id: String, _ price: Int, _ currency: String)
    -> Bill
  {
    Bill {
      ($0.id, $0.title) = (id, "Hay");
      ($0.price, $0.currency) = (price, currency)
    }
  }

  private func currency(_ id: String) async throws -> FoamUI.Currency {
    try #require(try await Currencies(x: x).find(id))
  }

  @Test(arguments: [
    ("CAD", 1200, "$12.00"), ("CAD", -5, "($0.05)"), ("JPY", 1200, "JP¥1,200"),
    ("HAY", 125, "bales\u{a0}12.5"), ("OATS", 125, "12.5 OATS"),
    ("CAD", Int.max, "$92,233,720,368,547,758.07")
  ])
  func anAmountIsShownWithTheDecimalsOfItsCurrency(
    _ id: String,
    _ amount: Int,
    _ shown: String
  ) async throws {
    #expect(try await currency(id).format(amount, canada) == shown)
  }

  @Test func theFieldHasTheAmountThatItsTextSays() {
    let typed: [(String, Int, Locale, Int?)] = [
      ("12", 2, canada, 1200), ("12.", 2, canada, 1200),
      ("12.5", 2, canada, 1250), (".5", 2, canada, 50), ("", 2, canada, 0),
      ("-", 2, canada, 0), ("-0.05", 2, canada, -5),
      ("12.505", 2, canada, nil), ("12.5", 0, canada, nil),
      ("1,5", 2, canada, nil), ("1,250.5", 2, canada, 125_050),
      ("12a", 2, canada, nil), ("--1", 2, canada, nil),
      ("12,5", 2, germany, 1250), ("12.5", 2, germany, nil),
      ("1.250", 2, germany, 125_000), ("1.250", 3, canada, 1250),
      ("٠٫٠٥", 2, Locale(identifier: "ar_EG"), 5),
      ("92233720368547758.07", 2, canada, .max),
      ("92233720368547758.08", 2, canada, nil)
    ]
    for (text, precision, locale, amount) in typed {
      #expect(UnitText.amount(of: text, precision, locale) == amount, "\(text)")
    }
  }

  @Test(arguments: ["en_CA", "de_DE", "ar_EG", "sv_SE", "de_CH", "fa_IR"])
  func theTextOfAnAmountIsReadBackAsThatAmount(_ locale: String) {
    let locale = Locale(identifier: locale)
    for amount in [1, -1, 99, 100, -1250, 123_456_789, .max, .min + 1] {
      for precision in [0, 1, 2, 3, 8] {
        let text = UnitText.text(for: amount, precision, locale)
        #expect(UnitText.amount(of: text, precision, locale) == amount)
        let cell = UnitText.cell(amount, precision)
        #expect(UnitText.amount(ofCell: cell, precision, locale) == amount)
      }
    }
  }

  @Test func aCurrencyThatIsNotKnownIsNotGuessed() async throws {
    let currencies = Currencies(x: x)
    #expect(currencies[""] == .currency(nil))
    #expect(currencies["CAD"] == .none, "nothing is shown before the answer")
    #expect(try await currencies.find("XXX") == nil)
    #expect(currencies["XXX"] == .currency(nil))
  }

  @Test func withNoAnswerTheAmountIsNotShownAsAPlainNumber() async throws {
    let server = Connection(box), x = Context(box: server)
    let currencies = Currencies(x: x)
    await server.cut()
    await currencies.want("CAD")
    #expect(currencies["CAD"] == .failed)
    await server.mend()
    await currencies.want("CAD")
    #expect(try await currencies.find("CAD")?.precision == 2)
    await server.cut()
    await currencies.readAgain()
    #expect(currencies["CAD"] != .failed, "the old answer stays")
  }

  @Test func aLimitIsAnAmountToo() async throws {
    let currencies = Currencies(x: x)
    try await currencies.find("CAD")
    let bill = Self.bill("a", 1_000_001, "CAD")
    let problem = try #require(Bill.PRICE.problem(in: bill))
    let cad = try await currency("CAD").format(1_000_000)
    #expect(
      currencies.message(for: problem, of: Bill.PRICE, in: bill)
        == "This must be \(cad) or less."
    )
  }

  @Test func aListHasTheAmountAndNoFilterForIt() {
    let bill = Self.bill("a", 1250, "CAD")
    #expect(
      RowSummary(object: bill, daoKey: "").others.map(\.name) == ["price"]
    )
    #expect(Bill.PRICE.filterKind == nil)
    #expect(Bill.PRICE.text(in: bill) == nil, "1250 is not what it costs")
  }

  // ---- files

  private func read(_ text: String, _ locale: Locale? = nil) async throws
    -> RowImport<Bill>
  {
    let rows = RowImport<Bill>(
      try #require(RowFile(Data(text.utf8))),
      into: "billDAO",
      allows: Set(Permission.allCases),
      names: ReferenceNames(x: x),
      locale: locale ?? canada
    )
    await rows.read()
    #expect(rows.problem == nil)
    return rows
  }

  @Test func aFileHasEachAmountWithItsCurrency() async throws {
    let files = try await RowExport(
      DAOList<Bill>(x.dao("billDAO")),
      columns: [Bill.PRICE],
      title: "Bills",
      names: ReferenceNames(x: x)
    )
    let text = try String(contentsOf: files.csv, encoding: .utf8)
    #expect(text.contains("\"Price\",\"Currency\",\"Id\"\n"))
    for line in [
      #""12.50","CAD","a""#, #""1250","JPY","b""#, #""1250",,"d""#,
      #""-0.05","CAD","e""#
    ] { #expect(text.contains(line), "\(line)") }
    for locale in [canada, germany] {
      let rows = try await read(text, locale)
      #expect(rows.lines.allSatisfy { $0.outcome == .same })
    }
  }

  @Test func anAmountIsReadWithTheCurrencyOfItsRow() async throws {
    let rows = try await read(
      """
      Price,Title,Currency,Id
      12.5,Hay,CAD,
      12.5,Hay,JPY,
      12.50,Hay,JOD,a
      12.505,Hay,CAD,
      13,Hay,,b
      1250,Hay,JPY,c
      """
    )
    let prices = rows.lines.map(\.record.draft.price)
    #expect(prices[0] == 1250 && prices[2] == 12_500 && prices[5] == 1250)
    #expect(rows.lines[4].record.draft.currency.isEmpty && prices[4] == 13)
    let isWrong = rows.lines.map {
      if case .wrong = $0.outcome { true } else { false }
    }
    #expect(isWrong == [false, true, false, true, false, false])
    #expect(
      rows.lines[2].outcome == .changed && rows.lines[5].outcome == .changed
    )
  }

  @Test func aFileIsNotReadWithoutTheCurrencies() async throws {
    let rows = RowImport<Bill>(
      try #require(RowFile(Data("Price,Id\n13,a\n".utf8))),
      into: "billDAO",
      allows: Set(Permission.allCases),
      names: ReferenceNames(
        x: Context(box: WithoutCurrencies(rows: box), models: Context.served)
      )
    )
    await rows.read()
    #expect(rows.problem is URLError && rows.lines.isEmpty)
  }
}

/// A server whose currencyDAO gives no answer.
private struct WithoutCurrencies: Box {
  let rows: MemoryBox

  func send(_ message: RPCMessage) async throws -> JSON {
    if message.service == "currencyDAO" { throw URLError(.timedOut) }
    return try await rows.send(message)
  }
}
