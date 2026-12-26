/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation
import Synchronization

/// The changes of one person that wait on this phone, for all DAOs. There is
/// one object for each person as long as the app runs, however many contexts
/// use it: two of them would write over each other in the file.
final class UnsentList: Sendable {
  let rows: MDAO<UnsentChange>
  /// Only one change is on its way at a time.
  let turn = Turn()
  private let listeners = Mutex<[UUID: Listener]>([:])

  private struct Listener {
    let daoKey: String
    let events: AsyncThrowingStream<DAOEvent, any Error>.Continuation
  }

  private init(_ storage: FileSystemStorage) {
    rows =
      JDAO(
        F3FileJournal(
          filename: "unsent",
          storage: storage,
          salvage: UnsentChange.init(unreadable:)
        )
      ).mdao
  }

  private static let all = Mutex<[String: UnsentList]>([:])

  static func of(_ storage: FileSystemStorage) -> UnsentList {
    all.withLock { all in
      let folder = storage.folder.standardizedFileURL.path
      if let list = all[folder] { return list }
      let list = UnsentList(storage)
      all[folder] = list
      return list
    }
  }

  func update<Answer: Sendable>(
    _ id: String,
    _ change: @Sendable (inout UnsentChange?) throws -> Answer
  ) async throws -> Answer { try await rows.update(id, change) }

  /// Changes what a person was shown, and answers with what is left of it: one
  /// change or none. nil when it is another one by now.
  func replace(
    _ shown: UnsentChange,
    _ decision: @Sendable (inout UnsentChange?) -> Void
  ) async throws -> [UnsentChange]? {
    try await update(shown.id) { change in
      guard let now = change, now.edits == shown.edits,
        now.waitsFor == shown.waitsFor, now.theirs == shown.theirs
      else { return nil }
      decision(&change)
      return change.map { [$0] } ?? []
    }
  }

  /// In the order in which they go out.
  func changes() async throws -> [UnsentChange] {
    try await rows.orderBy(UnsentChange.CREATED).select()
  }

  /// The rows of the server that this phone hears of when a change is sent, or
  /// when a person decides.
  func listen(
    to daoKey: String,
    _ events: AsyncThrowingStream<DAOEvent, any Error>.Continuation
  ) -> UUID {
    let id = UUID()
    listeners.withLock { $0[id] = Listener(daoKey: daoKey, events: events) }
    return id
  }

  func leave(_ id: UUID) { listeners.withLock { $0[id] = nil } }

  func tell(_ daoKey: String, _ event: DAOEvent) {
    let all = listeners.withLock { Array($0.values) }
    for listener in all where listener.daoKey == daoKey {
      listener.events.yield(event)
    }
  }
}

/// Lets one caller in at a time, in the order in which they came.
actor Turn {
  private var isTaken = false
  private var waiting: [CheckedContinuation<Void, Never>] = []

  func callAsFunction<Answer: Sendable>(
    _ work: @Sendable () async -> Answer
  ) async -> Answer {
    if isTaken {
      await withCheckedContinuation { waiting.append($0) }
    }
    isTaken = true
    let answer = await work()
    if waiting.isEmpty {
      isTaken = false
    } else {
      // it stays taken, so that nobody else comes in between
      waiting.removeFirst().resume()
    }
    return answer
  }
}

extension FileSystemStorage {
  /// Where the unsent changes of a person are: beside this folder, because
  /// they stay when the person signs out.
  func unsentChanges(of userId: Int) -> FileSystemStorage {
    let name = folder.lastPathComponent + "-unsent"
    return FileSystemStorage(
      folder: folder.deletingLastPathComponent().appending(path: name)
        .appending(path: String(userId))
    )
  }
}
