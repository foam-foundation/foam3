/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import Network
import SwiftUI

/// The changes of the person that the server does not have yet, for the marks,
/// the bar over a list and the page "Not sent yet". It follows `x.unsent`, and
/// sends again when the connection is back.
@Observable
final class Unsent {
  private struct Row: Hashable {
    let daoKey: String, key: String
  }

  let x: Context
  /// Those that wait for the person come first. Then the oldest is first.
  private(set) var changes: [UnsentChange] = []
  private var byRow: [Row: UnsentChange] = [:]
  /// The session ended, so nothing goes out until the person signs in.
  private(set) var signedOut: RemoteException?
  @ObservationIgnored private var work: [Task<Void, Never>] = []

  init(x: Context) { self.x = x }

  isolated deinit { for task in work { task.cancel() } }

  /// How many wait for the person.
  var questions: Int { changes.count { $0.waitsFor.isForPerson } }

  func change(of key: String, in daoKey: String) -> UnsentChange? {
    byRow[Row(daoKey: daoKey, key: key)]
  }

  /// Goes on for as long as the screens are there, also under another page.
  /// - reaches: true each time that there is a connection, and false when it
  ///   breaks.
  func follow(
    _ reaches: some AsyncSequence<Bool, Never> & Sendable = Unsent.connection()
  ) {
    guard work.isEmpty else { return }
    let signals = x.unsent.signals()
    work = [
      Task { [weak self] in for await _ in signals { await self?.read() } },
      Task { [weak self] in
        var isReached = true
        for await reaches in reaches {
          if reaches, !isReached { await self?.refresh() }
          isReached = reaches
        }
      }
    ]
  }

  private static func connection() -> AsyncStream<Bool> {
    AsyncStream { reaches in
      let monitor = NWPathMonitor()
      monitor.pathUpdateHandler = {
        reaches.yield($0.status == .satisfied)
      }
      reaches.onTermination = { _ in monitor.cancel() }
      monitor.start(queue: .global(qos: .utility))
    }
  }

  private func read() async {
    guard
      let all = try? await x.unsent.orderBy(UnsentChange.CREATED).select()
    else { return }
    changes =
      all.filter(\.waitsFor.isForPerson)
      + all.filter { !$0.waitsFor.isForPerson }
    byRow = Dictionary(
      all.map { (Row(daoKey: $0.daoKey, key: $0.objId), $0) }
    ) { first, _ in first }
  }

  /// Sends what waits, and reads the copies on the phone again. Many screens
  /// can ask at the same time: they share one round, and one reading.
  func refresh() async { hear(await x.refresh()) }
  func send() async { hear(await x.sendUnsent()) }

  /// A screen opens.
  func open() async {
    async let copies: Void = x.fillCopies()
    await send()
    await copies
  }

  private func hear(_ end: (any Error)?) {
    let end = end as? RemoteException
    signedOut = end?.isSignedOut == true ? end : nil
  }
}

extension DAO {
  /// One signal for all the changes that come while a screen still reads the
  /// ones before.
  func signals() -> AsyncStream<Void> {
    let events = listen()
    let (signals, signal) = AsyncStream.makeStream(
      of: Void.self,
      bufferingPolicy: .bufferingNewest(1)
    )
    let work = Task {
      do { for try await _ in events { signal.yield() } } catch {}
      signal.finish()
    }
    signal.onTermination = { _ in work.cancel() }
    return signals
  }
}

// MARK: One change as a person reads it

/// What a change does to its row, with the row as this person wants it and as
/// it is on the server.
struct ChangedRow<Of: FObject> {
  struct Value: Identifiable {
    let property: any PropertyInfo
    var id: String { property.name }
  }

  /// nil when the row is to be removed.
  let mine: Of?
  /// nil when nobody has to choose between two rows.
  let theirs: Of?
  private let before: Of?
  private let change: UnsentChange

  /// nil when this app cannot read the row at all.
  init?(_ change: UnsentChange) {
    self.change = change
    mine = Of(json: change.wanted)
    before = Of(json: change.before)
    theirs = Of(json: change.theirs)
    if (mine ?? before ?? theirs) == nil { return nil }
  }

  var name: String { (mine ?? before ?? theirs)?.toSummary() ?? "" }

  /// The properties that a person has to choose about.
  var disputed: [Value] {
    Of.properties.filter { change.conflicts.contains($0.name) }
      .map(Value.init)
  }

  /// What the person did.
  var whatChanged: String {
    let label = Of.classInfo.label
    guard let mine else {
      return String(localized: "\(label), deleted", bundle: #bundle)
    }
    guard !change.isNew else {
      return String(localized: "\(label), new", bundle: #bundle)
    }
    let changed = Of.properties.filter { property in
      before.map { !property.isSame($0, mine) } ?? false
    }.map(\.label)
    guard !changed.isEmpty else {
      return String(localized: "\(label), changed", bundle: #bundle)
    }
    return String(
      localized: "\(label), changed: \(changed.formatted(.list(type: .and)))",
      bundle: #bundle
    )
  }
}

/// What a person can decide about a change.
enum Decision: CaseIterable, Identifiable {
  case keepMine, takeTheirs, sendAgain, giveUp

  var id: Self { self }

  func run(on change: UnsentChange, _ x: Context) async throws {
    switch self {
    case .keepMine: try await change.keepMine(x)
    case .takeTheirs: try await change.takeTheirs(x)
    case .sendAgain: try await change.sendAgain(x)
    case .giveUp: try await change.giveUp(x)
    }
  }
}

extension UnsentChange {
  /// Two rows to choose from make "give up" the same as "take theirs", or
  /// worse: it also loses what nobody disputes.
  var decisions: [Decision] {
    switch waitsFor {
    case .CONFLICT, .REMOVED_ROW, .CHANGED_ROW: [.keepMine, .takeTheirs]
    case .REFUSAL, .DISCARDED_ROW: [.sendAgain, .giveUp]
    case .CONNECTION, .ANOTHER_VERSION: [.giveUp]
    }
  }

  /// Why it is not sent yet, and what happens next.
  var message: String {
    switch waitsFor {
    case .CONNECTION where reason.isEmpty:
      String(
        localized:
          "This goes out by itself when there is a connection and you are signed in.",
        bundle: #bundle
      )
    case .CONNECTION:
      String(
        localized:
          "The server could not save this. The app tries again by itself.",
        bundle: #bundle
      )
    case .CONFLICT:
      String(
        localized:
          "You and somebody else changed the same thing. Which one is right?",
        bundle: #bundle
      )
    case .REMOVED_ROW:
      String(
        localized:
          "Somebody else deleted this before your change was sent. Keep yours to make it again, or take theirs to leave it deleted.",
        bundle: #bundle
      )
    case .CHANGED_ROW:
      String(
        localized:
          "Somebody else changed this before you deleted it. Keep yours to delete it, or take theirs to keep it.",
        bundle: #bundle
      )
    case .DISCARDED_ROW:
      String(
        localized:
          "This belongs to something new that you discarded, so the server does not know it.",
        bundle: #bundle
      )
    case .REFUSAL where reason.isEmpty:
      String(localized: "The server did not accept this.", bundle: #bundle)
    case .REFUSAL:
      String(
        localized: "The server did not accept this: \(reason)",
        bundle: #bundle
      )
    case .ANOTHER_VERSION:
      String(
        localized:
          "This version of the app cannot send this. It waits for an update of the app.",
        bundle: #bundle
      )
    }
  }
}
