/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import Foundation

// Rows in a file: a spreadsheet as text (CSV), or JSON.

/// The rows of a file that a person picked, before the cells are converted to
/// values.
struct RowFile {
  enum Cell: Hashable {
    /// As a person or a spreadsheet writes it.
    case text(String)
    /// As it travels.
    case json(JSON)
  }

  struct Row {
    /// As a spreadsheet numbers it, where the names of the columns are row 1.
    let number: Int
    let cells: [String: Cell]
  }
  let columns: [String]
  let rows: [Row]
  let isJSON: Bool

  /// nil for a file without rows.
  init?(_ url: URL) {
    let isOpen = url.startAccessingSecurityScopedResource()
    defer { if isOpen { url.stopAccessingSecurityScopedResource() } }
    guard let data = try? Data(contentsOf: url) else { return nil }
    self.init(data)
  }

  init?(_ data: Data) {
    switch try? JSON(parsing: data) {
    case .array(let objects): self.init(objects)
    case .object(let fields): self.init([.object(fields)])
    default:
      // an older Excel writes the letters of Windows
      guard
        let text = String(data: data, encoding: .utf8)
          ?? String(data: data, encoding: .windowsCP1252)
      else { return nil }
      self.init(CSV.rows(text))
    }
    if rows.isEmpty { return nil }
  }

  private init(_ objects: [JSON]) {
    isJSON = true
    rows = objects.enumerated().compactMap { place, object in
      guard case .object(let fields) = object else { return nil }
      return Row(
        number: place + 1,
        cells: fields.filter { $0.key != "class" }.mapValues(Cell.json)
      )
    }
    columns = Set(rows.flatMap(\.cells.keys)).sorted()
  }

  private init(_ lines: [[String]]) {
    isJSON = false
    let columns = (lines.first ?? []).map {
      $0.trimmingCharacters(in: .whitespacesAndNewlines)
    }
    self.columns = columns.filter { !$0.isEmpty }
    rows = lines.enumerated().dropFirst().compactMap { place, cells in
      if cells.allSatisfy(\.isEmpty) { return nil }
      return Row(
        number: place + 1,
        cells: Dictionary(zip(columns, cells.map(Cell.text))) { first, _ in
          first
        }
      )
    }
  }
}

/// Cells between commas, as foam3's CSVTableOutputter writes them.
enum CSV {
  static func text(_ rows: [[String]]) -> String {
    // Excel reads the letters of Windows unless the file starts with this mark
    "\u{FEFF}"
      + rows.map { $0.map(cell).joined(separator: ",") }.joined(separator: "\n")
  }

  private static func cell(_ text: String) -> String {
    text.isEmpty
      ? ""
      : "\""
        + text.replacingOccurrences(of: "\"", with: "\"\"", options: .literal)
        + "\""
  }

  static func rows(_ text: String) -> [[String]] {
    // by scalars, because Swift takes \r\n, and a quote with an accent after
    // it, for one letter
    let letters = Array(text.unicodeScalars.drop { $0 == "\u{FEFF}" }),
      separator = separator(of: letters)
    var rows: [[String]] = [], row: [String] = [],
      cell = String.UnicodeScalarView(), isQuoted = false, place = 0
    func endCell() { row.append(String(cell)); cell = .init() }
    func endRow() { endCell(); rows.append(row); row = [] }
    while place < letters.count {
      let letter = letters[place],
        next = place + 1 < letters.count ? letters[place + 1] : nil
      place += 1
      switch letter {
      case "\"" where isQuoted && next == "\"": cell.append(letter); place += 1
      case "\"" where isQuoted || cell.isEmpty: isQuoted.toggle()
      case separator where !isQuoted: endCell()
      case "\r" where !isQuoted && next == "\n": break
      case "\n" where !isQuoted, "\r" where !isQuoted: endRow()
      default: cell.append(letter)
      }
    }
    if !cell.isEmpty || !row.isEmpty { endRow() }
    return rows
  }

  /// Excel writes a semicolon in many countries, and a tab when it copies. The
  /// first line, with the names of the columns, shows which.
  private static func separator(of letters: [Unicode.Scalar]) -> Unicode.Scalar
  {
    let first = letters.prefix { $0 != "\n" && $0 != "\r" }
    return [",", ";", "\t"].max { a, b in
      first.count { $0 == a } < first.count { $0 == b }
    } ?? ","
  }
}

/// "Cleaned (America/Halifax)": a column whose times are those of that zone.
struct ZonedColumn {
  let name: String, zone: TimeZone

  init?(_ column: String) {
    guard let parts = column.wholeMatch(of: /(.+?)\s*\(([^()]+)\)/),
      let zone = TimeZone(identifier: String(parts.2))
    else { return nil }
    (name, self.zone) = (String(parts.1), zone)
  }
}

extension FObject {
  static var idInfo: (any PropertyInfo)? {
    properties.first { $0.name == "id" }
  }

  /// The name of a column in a file: its label, or its name where two have the
  /// same label. A column of times names their time zone, because the cells
  /// cannot: a spreadsheet takes "2026-12-24 23:30:00 -04:00" for a text and
  /// not for a time.
  static func column(_ property: any PropertyInfo, _ zone: TimeZone = .current)
    -> String
  {
    property.isTime
      ? "\(title(property)) (\(zone.identifier))" : title(property)
  }

  static func property(under column: String) -> (any PropertyInfo)? {
    named(column)
      ?? ZonedColumn(column).flatMap { named($0.name) }.flatMap {
        $0.isTime ? $0 : nil
      }
  }

  private static func title(_ property: any PropertyInfo) -> String {
    properties.count { $0.label == property.label } == 1
      ? property.label : property.name
  }

  private static func named(_ column: String) -> (any PropertyInfo)? {
    let isIt = { (name: String?) in
      name?.caseInsensitiveCompare(column) == .orderedSame
    }
    return properties.first { isIt(title($0)) }
      ?? properties.first { isIt($0.name) || isIt($0.shortName) }
  }
}

extension PropertyInfo {
  typealias Names = [ReferenceNames.Target: String]

  /// A time, and not a day: which moment it is depends on the time zone.
  var isTime: Bool { Value.self is Date?.Type && view != .day }
  var isReference: Bool { if case .reference = view { true } else { false } }

  func target(in row: some FObject) -> ReferenceNames.Target? {
    if case .reference(let daoKey) = view {
      .init(daoKey: daoKey, id: get(row).json)
    } else {
      nil
    }
  }

  /// The value as text in a cell. A reference is written as the name of its
  /// row, or as its id when that row is gone. A value that could not be worked
  /// out is an empty cell.
  /// - precision: the decimals of the currency, for an amount of money.
  func cell(
    in row: some FObject,
    _ names: Names,
    _ zone: TimeZone = .current,
    precision: Int? = nil
  ) -> String {
    guard let value = known(row) else { return "" }
    if let precision, let amount = value as? Int {
      return UnitText.cell(amount, precision)
    }
    if let target = target(in: row) {
      return target.id.isUnset ? "" : names[target] ?? target.id.text
    }
    return switch value as Any {
    case let text as String: text
    case let value as any FoamEnum: value.label
    case let flag as Bool: String(flag)
    case let number as Int: String(number)
    case let number as Double: CellNumber.text(number)
    case let date as Date:
      view == .day
        ? CellDate.day.string(from: date)
        : CellDate.time(zone).string(from: date)
    case let texts as [String]: texts.joined(separator: "\n")
    case let numbers as [Double]:
      numbers.map(CellNumber.text).joined(separator: "\n")
    case let nested as any NestedRecords: nested.names
    case let list as [JSON]: Self.json(.array(list))
    case let json as JSON: Self.json(json)
    default: ""
    }
  }

  private static func json(_ json: JSON) -> String {
    json.shownText == nil ? "" : String(decoding: json.data, as: UTF8.self)
  }

  /// Whether a cell can have the whole value. A nested record is written only
  /// as its name, and a value with no type of its own is not read back.
  var isWhollyInCell: Bool {
    !(Value.self is any NestedRecords.Type || Value.self is JSON.Type
      || Value.self is [JSON].Type)
  }

  /// The value of a cell, or nil when the text is no value of this type. A
  /// reference is looked up elsewhere.
  func value(ofCell text: String, in zone: TimeZone = .current) -> Value? {
    if text.isEmpty { return unset }
    if Value.self is Date?.Type {
      return CellDate.read(text, isDay: view == .day, in: zone).flatMap {
        Optional($0.date) as? Value
      }
    }
    let value: (any FoamValue)? =
      switch Value.self {
      case is String.Type: text
      case is [String].Type:
        text.split(whereSeparator: \.isNewline).map(String.init)
      case is Int.Type:
        Int(text) ?? CellNumber.read(text).flatMap { Int(exactly: $0) }
      case is Double.Type: CellNumber.read(text)
      case is [Double].Type: Self.numbers(text)
      case is Bool.Type: Self.flag(text)
      case let type as any FoamEnum.Type: Self.choice(text, in: type)
      default: nil
      }
    return value as? Value
  }

  /// Whether a cell has the date of the row, as exactly as the cell gives it: a
  /// spreadsheet leaves the seconds out when it saves.
  func isSameDate(
    cell text: String,
    in zone: TimeZone = .current,
    as row: some FObject
  ) -> Bool {
    guard let date = get(row) as Any as? Date,
      let parsed = CellDate.read(text, isDay: view == .day, in: zone)
    else { return false }
    return parsed.span.start <= date && date < parsed.span.end
  }

  private var unset: Value {
    if Value.self is any FoamEnum.Type { return value }
    return Value(json: "") ?? Value(json: .array([])) ?? Value(json: .null)
      ?? Value(json: 0) ?? value
  }

  private static func numbers(_ text: String) -> [Double]? {
    let lines = text.split(whereSeparator: \.isNewline)
    let numbers = lines.compactMap { CellNumber.read(String($0).trimmed) }
    return numbers.count == lines.count ? numbers : nil
  }

  private static func flag(_ text: String) -> Bool? {
    switch text.lowercased() {
    case "true", "yes", "1",
      String(localized: "Yes", bundle: #bundle).lowercased():
      true
    case "false", "no", "0",
      String(localized: "No", bundle: #bundle).lowercased():
      false
    default: nil
    }
  }

  private static func choice<E: FoamEnum>(_ text: String, in _: E.Type) -> (
    any FoamValue
  )? {
    E.allCases.first {
      [$0.label, "\($0)"].contains {
        $0.caseInsensitiveCompare(text) == .orderedSame
      }
    }
  }
}

enum CellNumber {
  /// A point and three digits: one and a bit to this app, and a thousand and
  /// more to a spreadsheet of a country that groups with a point.
  private static var eitherWay: Regex<Substring> {
    /-?[1-9]\d{0,2}\.\d{3}/
  }

  static func isEitherWay(_ text: String, _ locale: Locale = .current) -> Bool {
    locale.groupingSeparator == "." && text.wholeMatch(of: eitherWay) != nil
  }

  /// As this app writes it: a zero at the end where it could be read either
  /// way, so that its own file has one meaning.
  static func text(_ number: Double) -> String {
    if let whole = Int(exactly: number) { return String(whole) }
    return withOneMeaning(String(number))
  }

  static func withOneMeaning(_ text: String) -> String {
    text.wholeMatch(of: eitherWay) == nil ? text : text + "0"
  }

  /// As this app writes it, or as a spreadsheet does where the person lives:
  /// 1,234.5 or 1.234,5. A part between two marks that is not three digits long
  /// is no thousand, so 9,5 is refused in Canada and not read as 95.
  static func read(_ text: String, _ locale: Locale = .current) -> Double? {
    plain(text, locale).flatMap(Double.init)
  }

  /// The same number with a point and no other mark.
  static func plain(_ text: String, _ locale: Locale = .current) -> String? {
    text.wholeMatch(of: /-?\d+(\.\d+)?/) != nil ? text : localized(text, locale)
  }

  /// Only as it is written where the person lives.
  static func localized(_ text: String, _ locale: Locale) -> String? {
    let parts = text.components(separatedBy: locale.decimalSeparator ?? "."),
      whole = parts[0].components(separatedBy: locale.groupingSeparator ?? ",")
    guard parts.count <= 2, whole.dropFirst().allSatisfy({ $0.count == 3 })
    else { return nil }
    let plain = whole.joined() + (parts.count == 2 ? "." + parts[1] : "")
    return plain.wholeMatch(of: /-?\d+(\.\d+)?/) == nil ? nil : plain
  }
}

/// How a date is written in a cell: the same everywhere, and a spreadsheet
/// takes it for a date. A spreadsheet that saves the file again writes it as
/// the person's country does, so that is read too. The column names the zone of
/// its times. Without one, a time is one where the person is.
enum CellDate {
  struct ParsedDate {
    let date: Date
    /// All the time that the text can mean: 23:30 is a whole minute.
    let span: DateInterval
  }

  static let day = format("yyyy-MM-dd", .gmt)
  static func time(_ zone: TimeZone) -> DateFormatter { iso(zone).moments[0].0 }

  /// nil for a year of two digits: 24-12-26 is a day in 2024 for one person and
  /// in 2026 for another.
  static func read(
    _ text: String,
    isDay: Bool,
    _ locale: Locale = .current,
    in zone: TimeZone = .current
  ) -> ParsedDate? {
    guard text.contains(/\d{4}/) else { return nil }
    if isDay {
      let day = String(text.prefix { $0 != " " && $0 != "T" })
      // FOAM keeps a day as noon in Greenwich
      return ways(locale, zone).lazy.compactMap { $0.day.date(from: day) }.first
        .map {
          .init(
            date: $0.addingTimeInterval(12 * 3600),
            span: .init(start: $0, duration: 86_400)
          )
        }
    }
    for way in ways(locale, zone) {
      for (format, length) in way.moments {
        if let date = format.date(from: text) {
          return .init(date: date, span: .init(start: date, duration: length))
        }
      }
    }
    return nil
  }

  private struct Way {
    let day: DateFormatter
    /// The formats of a time, and the length of time that each format can
    /// express, such as a minute or a day.
    let moments: [(DateFormatter, TimeInterval)]

    init(
      _ day: String,
      _ zone: TimeZone,
      _ more: [(DateFormatter, TimeInterval)] = []
    ) {
      self.day = format(day, .gmt)
      moments =
        [
          (" HH:mm:ss", 1.0), (" HH:mm", 60), (" h:mm:ss a", 1),
          (" h:mm a", 60), ("", 86_400)
        ].map { (format(day + $0, zone), $1) } + more
    }
  }

  private struct Place: Hashable { let locale: Locale?, zone: TimeZone }
  private static var made: [Place: Way] = [:]

  /// A formatter is slow to make, and a file has thousands of dates.
  private static func way(_ place: Place, _ make: () -> Way) -> Way {
    if let way = made[place] { return way }
    let way = make()
    made[place] = way
    return way
  }

  private static func iso(_ zone: TimeZone) -> Way {
    way(Place(locale: nil, zone: zone)) {
      Way(
        "yyyy-MM-dd",
        zone,
        [
          ("yyyy-MM-dd'T'HH:mm:ssXXXXX", 1.0),
          ("yyyy-MM-dd'T'HH:mm:ss.SSSXXXXX", 0.001)
        ].map { (format($0, .gmt), $1) }
      )
    }
  }

  private static func ways(_ locale: Locale, _ zone: TimeZone) -> [Way] {
    [
      iso(zone),
      way(Place(locale: locale, zone: zone)) {
        Way(
          DateFormatter.dateFormat(
            fromTemplate: "yyyyMMdd",
            options: 0,
            locale: locale
          ) ?? "yyyy-MM-dd",
          zone
        )
      }
    ]
  }

  private static func format(_ format: String, _ zone: TimeZone)
    -> DateFormatter
  {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.timeZone = zone
    formatter.dateFormat = format
    return formatter
  }
}
