/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foundation

/// Reads come from a copy on the phone, and a write goes to the source first
/// and then into the copy (foam3's foam.dao.CachingDAO). The copy has every row
/// of the source, so it answers any query.
///
/// The copy is filled at the first read, which can be the one of
/// `Context.fillCopies`. It is read again at `refresh`, and when the source
/// reports that anything can have changed. The new rows replace
/// the old ones in one step, so a row that is gone from the source goes away
/// here too.
///
/// With a `JDAO` for its cache, the rows are there when the app starts with no
/// connection.
public struct CachingDAO<Of: FObject>: ProxyDAO {
  /// The source. What it says is right, and the copy follows it.
  public var delegate: any DAO<Of>
  private let copy: Copy
  private var isLive = false

  /// - patience: how long a read waits for the source when there are rows from
  ///   an earlier time.
  /// - confirm: throws when the rows that the source just answered can be
  ///   those of another user. Then the copy stays as it is.
  public init(
    src: any DAO<Of>,
    cache: MDAO<Of> = MDAO(),
    patience: Duration = .seconds(2),
    confirm: @escaping @Sendable () async throws -> Void = {}
  ) {
    delegate = src
    copy = Copy(of: src, in: cache, patience: patience, confirm: confirm)
  }

  public init(
    src: any DAO<Of>,
    cache: JDAO<Of>,
    patience: Duration = .seconds(2),
    confirm: @escaping @Sendable () async throws -> Void = {}
  ) {
    self.init(
      src: src,
      cache: cache.mdao,
      patience: patience,
      confirm: confirm
    )
  }

  /// It reads from the source, and what it writes still goes into the copy.
  public var live: any DAO<Of> {
    var live = self
    (live.delegate, live.isLive) = (delegate.live, true)
    return live
  }

  private var reads: any DAO<Of> {
    get async throws { isLive ? delegate : try await copy.ready() }
  }

  public func find(_ id: some FoamValue) async throws -> Of? {
    try await reads.find(id)
  }

  public func select_<S: Sink>(
    _ sink: S,
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws -> S where S.Of == Of {
    try await reads.select_(
      sink,
      skip: skip,
      limit: limit,
      order: order,
      predicate: predicate
    )
  }

  public var traits: DAOTraits { delegate.traits.union(.cache) }

  @discardableResult
  public func put(_ object: Of) async throws -> Of {
    var start = Edit.start(of: object)
    if start == nil { start = await copy.start(of: object) }
    do {
      let row = try await Edit.starting(start, object) {
        try await delegate.put(object)
      }
      return await copy.isSaved(row)
    } catch {
      await copy.isRefused(object.key)
      throw error
    }
  }

  public func remove(_ object: Of) async throws {
    try await delegate.remove(object)
    await copy.rows.mirror(nil, key: object.key)
  }

  public func removeAll_(
    skip: Int,
    limit: Int,
    order: Order?,
    predicate: Predicate?
  ) async throws {
    try await delegate.removeAll_(
      skip: skip,
      limit: limit,
      order: order,
      predicate: predicate
    )
    let gone = try? await copy.rows.select_(
      ArraySink(),
      skip: skip,
      limit: limit,
      order: order,
      predicate: predicate
    ).array
    for row in gone ?? [] { await copy.rows.mirror(nil, key: row.key) }
    // the source can have refused some of them
    await copy.reset()
  }

  /// The changes of the copy. The first one starts the reading of the source.
  public func listen() -> AsyncThrowingStream<DAOEvent, any Error> {
    if isLive { return delegate.listen() }
    Task { _ = try? await copy.ready() }
    return copy.rows.listen()
  }

  /// foam3's `PURGE_CMD` reads the source again. Every other command goes on to
  /// the source.
  @discardableResult
  public func cmd(_ command: JSON) async throws -> JSON {
    guard command == "PURGE_CMD" else {
      return try await delegate.cmd(command)
    }
    await copy.reset()
    return true
  }

  public func refresh() async throws {
    try await delegate.refresh()
    try await copy.refresh()
  }
}

extension CachingDAO {
  /// The rows of the source, and what is known about how new they are.
  private actor Copy {
    let rows: MDAO<Of>
    private let src: any DAO<Of>
    private let patience: Duration
    private let confirm: @Sendable () async throws -> Void
    private var filling: Task<Void, any Error>?
    private var listening: Task<Void, Never>?
    /// Nothing has changed since the last filling, as far as anybody knows.
    private var isFilled = false
    /// Something can have changed since the filling began, so its rows can be
    /// too old already.
    private var isOutdated = false
    /// The source gave no answer the last time.
    private var isUnreachable = false

    init(
      of src: any DAO<Of>,
      in rows: MDAO<Of>,
      patience: Duration,
      confirm: @escaping @Sendable () async throws -> Void
    ) {
      (self.src, self.rows, self.patience) = (src, rows, patience)
      self.confirm = confirm
    }

    deinit { listening?.cancel() }

    /// The rows for a read. Without a copy it waits for the source. With one,
    /// it waits a moment for newer rows, and not at all when there was no
    /// connection the last time.
    func ready() async throws -> MDAO<Of> {
      let hasCopy = try await rows.isLoaded()
      if isFilled { return rows }
      let wasUnreachable = isUnreachable, filling = fill()
      if !hasCopy {
        try await Self.wait(for: filling)
      } else if !wasUnreachable {
        do { try await Self.wait(for: filling, atMost: patience) } catch
          where OfflineBox.isNoAnswer(error)
        {}
      }
      return rows
    }

    /// The row that a change starts from: the one that the phone shows. It is
    /// nil when the phone never had the rows.
    func start(of object: Of) async -> UnsentChange.Start<Of>? {
      guard (try? await rows.isLoaded()) == true else { return nil }
      return (try? await rows.find(object.key)).map { .row($0) } ?? .new
    }

    /// The row to show after a save. A change that waits is laid over the row
    /// that is here, which can be newer than the one that was saved.
    func isSaved(_ row: Of) async -> Of {
      if let shown = await showWaiting(row.key) { return shown }
      await rows.mirror(row, key: row.key)
      return row
    }

    /// A change of this row that waits already can be another one now.
    func isRefused(_ key: String) async { _ = await showWaiting(key) }

    private func showWaiting(_ key: String) async -> Of? {
      let waiting = try? await src.unsentChanges().first { $0.objId == key }
      let here = try? await rows.find(key)
      guard let shown = waiting?.laid(over: here) else { return nil }
      await rows.show(shown, key: key)
      return shown
    }

    /// Reads the source again when there is a copy of it. While it runs, a read
    /// gets the old rows.
    func refresh() async throws {
      guard try await rows.isLoaded() else { return }
      // one that runs already can have read the rows before this call
      if filling != nil { isOutdated = true }
      try await Self.wait(for: fill())
    }

    /// Anything can have changed in the source. Before the first read there is
    /// nothing to read again.
    func reset() {
      guard isFilled || isUnreachable || filling != nil else { return }
      isOutdated = true
      isFilled = false
      _ = fill()
    }

    private func fill() -> Task<Void, any Error> {
      if let filling { return filling }
      listen()
      let task = Task { try await self.readSource() }
      filling = task
      return task
    }

    private func readSource() async throws {
      defer { filling = nil }
      do {
        repeat {
          isOutdated = false
          await rows.startLoad()
          let all = try await src.live.select()
          try await confirm()
          try await rows.bulkLoad(all, unsent: src.unsentChanges())
        } while isOutdated
        (isFilled, isUnreachable) = (true, false)
      } catch {
        await rows.endLoad()
        isFilled = false
        isUnreachable = OfflineBox.isNoAnswer(error)
        throw error
      }
    }

    /// Waits for the end of a task, or for a time. It ends when the caller is
    /// cancelled, and the task goes on for the others who wait for it.
    private static func wait(
      for task: Task<Void, any Error>,
      atMost time: Duration? = nil
    ) async throws {
      let (ends, end) = AsyncStream.makeStream(
        of: Result<Void, any Error>.self
      )
      Task { end.yield(await task.result) }
      let clock = time.map { time in
        Task {
          try await Task.sleep(for: time)
          end.yield(.success(()))
        }
      }
      defer { clock?.cancel() }
      for await result in ends { return try result.get() }
      try Task.checkCancellation()
    }

    /// Follows the changes of the source, where it can report them. Without
    /// that the copy is as new as the last `refresh`.
    private func listen() {
      guard listening == nil else { return }
      let events = src.live.listenAgain()
      listening = Task { [weak self] in
        for await event in events { await self?.hear(event) }
        await self?.stopListening()
      }
    }

    private func hear(_ event: DAOEvent) async {
      switch event {
      case .put(let json):
        if let row = Of(json: json) { await mirror(row, key: row.key) }
      case .remove(let json): await mirror(nil, key: Of.key(of: json))
      case .reset: reset()
      }
    }

    /// A row that arrives, with the change of this phone that the source does
    /// not have yet.
    private func mirror(_ row: Of?, key: String) async {
      let unsent = try? await src.unsentChanges().first { $0.objId == key }
      await rows.mirror(unsent.map { $0.laid(over: row) } ?? row, key: key)
    }

    private func stopListening() { listening = nil }
  }
}
