/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// The row that a person started from, on its way from the form to the DAO
/// that compares it. It goes past the decorators of the app, which do not have
/// to know of it. foam3 hands such things down in the context: `put_(x, obj)`.
struct Edit: Sendable {
  @TaskLocal private static var current: Edit?

  /// The row before the edit, or null for a new row.
  let before: JSON
  private let isFound: Bool
  private let key: String
  private let cls: String

  /// Where the edit of a row started. A row without an id is a new one.
  static func start<Of: FObject>(of row: Of) -> UnsentChange.Start<Of> {
    // a decorator can save other rows of the class meanwhile
    if let edit = current, edit.cls == row.instance_.cls, edit.key == row.key {
      guard let before = Of(json: edit.before) else { return .new }
      return edit.isFound ? .found(before) : .row(before)
    }
    return row.hasNoID ? .new : .unknown
  }

  nonisolated(nonsending) static func starting<Of: FObject, Answer>(
    _ start: UnsentChange.Start<Of>,
    _ row: Of,
    _ work: nonisolated(nonsending) () async throws -> Answer
  ) async rethrows -> Answer {
    if case .unknown = start { return try await work() }
    let isFound = if case .found = start { true } else { false }
    let edit = Edit(
      before: start.row.json,
      isFound: isFound,
      key: row.key,
      cls: row.instance_.cls
    )
    return try await $current.withValue(edit, operation: work)
  }
}

extension DAO {
  /// Saves the row that a person edited. `before` is the row as it was when
  /// they started, or nil for a new one. With `saf`, a value that somebody else
  /// saved since then is not overwritten: a person decides.
  ///
  /// A plain `put` compares with the row that the phone has at that moment. So
  /// an old row in hand would undo what somebody else changed since it was
  /// read.
  @discardableResult
  public func put(_ object: Of, startedFrom before: Of?) async throws -> Of {
    try await Edit.starting(before.map { .row($0) } ?? .new, object) {
      try await put(object)
    }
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
