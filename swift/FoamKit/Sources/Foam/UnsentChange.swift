/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// A change of one row that the server does not have yet. All changes of a row
/// are one: the row before the first of them, and the row as the person wants
/// it.
public struct UnsentChange<Of: FObject>: Sendable {
  /// The row before the change, or nil for a new row.
  public let before: Of?
  /// The row that the person wants, or nil when it is to be removed.
  public let wanted: Of?

  public init(before: Of?, wanted: Of?) {
    (self.before, self.wanted) = (before, wanted)
  }

  var key: String { (wanted ?? before)?.key ?? "" }

  /// A row that arrives from the server, with this change on it: the values
  /// that the person changed, and the others as they are on the server. A row
  /// that the server does not have any more stays in sight.
  func laid(over row: Of?) -> Of? {
    guard let wanted else { return nil }
    guard var row, let before else { return wanted }
    let old = before.instance_.values, new = wanted.instance_.values
    for name in Set(old.keys).union(new.keys) where old[name] != new[name] {
      row.instance_.values[name] = new[name]
    }
    return row
  }
}
