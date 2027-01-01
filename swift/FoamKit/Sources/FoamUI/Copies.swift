/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import Foam
import Network
import SwiftUI

/// Keeps the copies on the phone in step with the server, for all screens. It
/// reads them again when the connection is back.
final class Copies {
  private let x: Context
  private var work: Task<Void, Never>?

  init(x: Context) { self.x = x }

  isolated deinit { work?.cancel() }

  /// Goes on for as long as the screens are there, also under another page.
  /// - reaches: true each time that there is a connection, and false when it
  ///   breaks.
  func follow(
    _ reaches: some AsyncSequence<Bool, Never> & Sendable = Copies.connection()
  ) {
    guard work == nil else { return }
    work = Task { [weak self] in
      var isReached = true
      for await reaches in reaches {
        if reaches, !isReached { await self?.refresh() }
        isReached = reaches
      }
    }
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

  /// Many screens can ask at the same time: they share one reading.
  func refresh() async { await x.refresh() }
  func fill() async { await x.fillCopies() }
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

extension View {
  func keepsInStep(_ names: ReferenceNames) -> some View {
    modifier(KeepsInStep(names: names))
  }
}

/// Fills the copies on the phone when a screen opens, and reads them again when
/// the person comes back to the app or signs in. An app does nothing for it.
private struct KeepsInStep: ViewModifier {
  let names: ReferenceNames
  @Environment(\.scenePhase) private var phase
  @Environment(\.isAskingToSignIn) private var isAskingToSignIn

  func body(content: Content) -> some View {
    content
      .task { await names.open() }
      .onChange(of: phase) { old, new in
        if new == .active, old != .active { refresh() }
      }
      .onChange(of: isAskingToSignIn?.wrappedValue) { _, isAsking in
        if isAsking == false { refresh() }
      }
  }

  private func refresh() { Task { await names.copies.refresh() } }
}
