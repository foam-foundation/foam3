/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import JavaScriptCore
import OSLog
import Synchronization

/// A JavaScript function of a model, such as the one that decides when a field
/// shows, or that works a field out from others. The model's own code runs
/// here, so there is no second copy of it in Swift.
public struct ModelFunction: Sendable {
  private let name: String
  private let functions: ModelFunctions
  private let reads: @Sendable () -> [any PropertyInfo]
  /// What it reads of a row.
  var properties: [any PropertyInfo] { reads() }

  /// - reads: the properties that the function reads. It is evaluated late,
  ///   because a function of a property may read that property.
  public init(
    _ name: String,
    in functions: ModelFunctions,
    reads: @autoclosure @escaping @Sendable () -> [any PropertyInfo]
  ) {
    self.name = name
    self.functions = functions
    self.reads = reads
  }

  /// Its answer for this row. nil when it fails, or when a value that it reads
  /// could not be worked out. The caller then takes the safer answer, such as
  /// hidden, or a confirmation.
  func callAsFunction(_ row: some FObject) -> JSON? {
    var values: [String: JSON] = [:]
    for property in reads() {
      guard let value = property.inModelFunction(row) else { return nil }
      values[property.name] = value
    }
    return functions.call(name, .object(values))
  }

  func isTrue(for row: some FObject) -> Bool { self(row)?.isTruthy ?? false }

  /// Whether what a person typed in one of these fields can change the answer.
  public func reads(any names: Set<String>) -> Bool {
    reads().contains {
      names.contains($0.name) || $0.expression?.reads(any: names) == true
    }
  }
}

extension JSON {
  /// As in JavaScript: null, zero and an empty text are false.
  var isTruthy: Bool { ![.null, false, 0, ""].contains(self) }
}

extension ModelFunction? {
  /// True when there is no function.
  public func allows(_ row: some FObject) -> Bool {
    map { $0.isTrue(for: row) } ?? true
  }
}

/// The functions of an app's models with all that they use, as one JavaScript
/// text (tools/swift/modelFunctions.js). The JavaScript engine starts when the
/// first function is called.
public final class ModelFunctions: Sendable {
  private let script: String
  private let started = Mutex<JSContext?>(nil)
  private static let log = Logger(subsystem: "foam", category: "modelFunctions")

  public init(_ script: String) { self.script = script }

  func call(_ name: String, _ row: JSON) -> JSON? {
    started.withLock { context in
      let js = context ?? JSContext()!
      if context == nil {
        js.evaluateScript(script)
        context = js
      }
      let answer = js.objectForKeyedSubscript("callModelFunction")?.call(
        withArguments: [name, String(decoding: row.data, as: UTF8.self)])
      if let fault = js.exception {
        js.exception = nil
        Self.log.error(
          "\(name, privacy: .public): \(fault.toString() ?? "", privacy: .public)"
        )
        return nil
      }
      return answer?.toString().flatMap { try? JSON(parsing: Data($0.utf8)) }
    }
  }
}
