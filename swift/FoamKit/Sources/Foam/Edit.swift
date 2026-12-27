/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// The row that a change starts from, on its way from the cache, which has it,
/// to the DAO that compares it. foam3 hands such things down in the context:
/// `put_(x, obj)`.
struct Edit: Sendable {
  @TaskLocal private static var current: Edit?

  /// The row before the change, or null for a new row.
  let before: JSON
  private let key: String
  private let cls: String

  /// Where the change of a row starts, or nil when nobody said it. A row
  /// without an id is a new one.
  static func start<Of: FObject>(of row: Of) -> UnsentChange.Start<Of>? {
    // a decorator can save other rows of the class meanwhile
    if let edit = current, edit.cls == row.instance_.cls, edit.key == row.key {
      return Of(json: edit.before).map { .row($0) } ?? .new
    }
    return row.hasNoID ? .new : nil
  }

  nonisolated(nonsending) static func starting<Of: FObject, Answer>(
    _ start: UnsentChange.Start<Of>?,
    _ row: Of,
    _ work: nonisolated(nonsending) () async throws -> Answer
  ) async rethrows -> Answer {
    guard let start else { return try await work() }
    let edit = Edit(
      before: start.row.json,
      key: row.key,
      cls: row.instance_.cls
    )
    return try await $current.withValue(edit, operation: work)
  }
}

extension FObject {
  /// The server gives the id, or this phone does. A junction is made and
  /// removed, and hardly ever changed, so one that comes from code is a new
  /// one.
  fileprivate var hasNoID: Bool {
    Self.isJunction
      || Self.properties.first { $0.name == "id" }.map {
        $0.isDefault(in: self)
      }
        ?? false
  }
}

extension PropertyInfo {
  fileprivate func isDefault(in row: some FObject) -> Bool {
    get(row) == value
  }
}
