/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import OSLog

/// Rows in a file on the phone, in foam3's journal format (foam3's
/// foam.dao.java.JDAO). It is an `MDAO` whose changes go into the file, so it
/// answers queries, and the rows are there again when the app starts.
public struct JDAO<Of: FObject>: ProxyDAO {
  public var delegate: any DAO<Of>
  /// The rows with their journal, for a `CachingDAO`.
  let mdao: MDAO<Of>

  /// - storage: the folder of the person, such as `x.storage`.
  public init(filename: String, storage: FileSystemStorage) {
    self.init(F3FileJournal(filename: filename, storage: storage))
  }

  init(_ journal: F3FileJournal<Of>) {
    mdao = MDAO(journal: journal)
    delegate = mdao
  }
}

/// The changes of a DAO, one on each line (foam3's foam.dao.F3FileJournal):
/// `p({…})` for a row, or for the values of a row that changed, and `r({…})`
/// for a row that was removed.
struct F3FileJournal<Of: FObject>: Sendable {
  let filename: String
  let storage: FileSystemStorage
  /// How many lines the file has.
  private(set) var lines = 0
  /// A write failed, or the last line has no end. The next change writes the
  /// whole file.
  private var isBroken = false
  /// Makes a row of a line that cannot be read, where no line may get lost.
  private let salvage: (@Sendable (Data) -> Of)?

  init(
    filename: String,
    storage: FileSystemStorage,
    salvage: (@Sendable (Data) -> Of)? = nil
  ) {
    self.filename = filename
    self.storage = storage
    self.salvage = salvage
  }

  /// The rows of the file, or nil when there is none. A line that cannot be
  /// read is left out: the app can have ended in the middle of the last one.
  mutating func replay() throws -> [String: Of]? {
    guard let data = try storage.read(filename) else { return nil }
    var rows: [String: Of] = [:]
    let entries = data.split(separator: UInt8(ascii: "\n"))
    var unread = 0
    lines = entries.count
    isBroken = !data.isEmpty && data.last != UInt8(ascii: "\n")
    for (place, entry) in entries.enumerated()
    where !Self.replay(entry, in: &rows) {
      unread += 1
      // a last line with no end was never written, so nothing of it is lost
      if let salvage, !(isBroken && place == lines - 1) {
        let row = salvage(Data(entry))
        rows[row.key] = row
      }
    }
    if unread > 0 {
      let name = filename, count = unread
      log.error("\(name, privacy: .public): \(count) lines were not read")
    }
    return rows
  }

  /// False when the line cannot be read.
  private static func replay(_ entry: Data, in rows: inout [String: Of]) -> Bool
  {
    // a comment, and the version of the app that wrote the file
    if entry.starts(with: Data("//".utf8))
      || entry.starts(with: Data("v(".utf8))
    {
      return true
    }
    guard entry.count > 3, entry.dropFirst().first == UInt8(ascii: "("),
      entry.last == UInt8(ascii: ")"),
      let json = try? JSON(parsing: entry.dropFirst(2).dropLast()),
      case .object(let changed) = json
    else { return false }
    let key = Of.key(of: json)
    switch entry.first {
    // foam3 writes `c` for a new row, and reads it as `p`
    case UInt8(ascii: "p"), UInt8(ascii: "c"):
      var values: [String: JSON] = [:]
      if case .object(let old) = rows[key]?.json { values = old }
      for (name, value) in Of.withFullNames(changed) {
        values[name] = value.isNull ? nil : value
      }
      rows[key] = Of(json: .object(values))
    case UInt8(ascii: "r"): rows[key] = nil
    default: return false
    }
    return true
  }

  /// Writes one change: a new row, new values of an old one, or a row that is
  /// gone.
  /// - rows: all rows, with this change in them.
  mutating func write(_ new: Of?, over old: Of?, rows: [String: Of]) throws {
    let line =
      if let new {
        Self.line("p", old.map { Self.changes(from: $0, to: new) } ?? new.json)
      } else if let old {
        Self.line("r", Self.changes(from: old, to: old))
      } else {
        Data()
      }
    // the history may be as long as the rows, and a short one does no harm
    if isBroken || lines > 2 * rows.count + 100 { return try compact(rows) }
    do {
      try storage.append(line, to: filename)
      lines += 1
    } catch is FileSystemStorage.Cleared {
      throw FileSystemStorage.Cleared()
    } catch {
      // a file cannot be opened while the phone is locked, and a new one can
      // still be made
      try compact(rows)
    }
  }

  /// Writes each row once, and no history. The file is replaced in one step.
  mutating func compact(_ rows: [String: Of]) throws {
    isBroken = true
    let text = rows.values.reduce(into: Data()) {
      $0 += Self.line("p", $1.json)
    }
    try storage.write(text, to: filename)
    (lines, isBroken) = (rows.count, false)
  }

  private static func line(_ operation: String, _ json: JSON) -> Data {
    Data("\(operation)(".utf8) + json.data + Data(")\n".utf8)
  }

  /// The id of the row with the values that changed. One that the row lost is
  /// null.
  private static func changes(from old: Of, to new: Of) -> JSON {
    guard case .object(let before) = old.json,
      case .object(let after) = new.json
    else { return new.json }
    let id: Set = ["class", "id", "sourceId", "targetId"]
    var changes = after.filter {
      id.contains($0.key) || before[$0.key] != $0.value
    }
    for name in before.keys where after[name] == nil { changes[name] = .null }
    return .object(changes)
  }
}

private let log = Logger(subsystem: "foam", category: "journal")
