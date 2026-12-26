/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// What a model has besides its data: how a person sees a property, and which
// values are valid. The screens in FoamUI read it.

/// A property of any type.
public protocol PropertyInfo: Sendable {
  associatedtype Value: FoamValue
  var name: String { get }
  var shortName: String? { get }
  var label: String { get }
  var help: String { get }
  var value: Value { get }
  var expression: ModelFunction? { get }
  var factory: ModelFunction? { get }
  var view: ViewSpec { get }
  var visibility: Visibility { get }
  var isRequired: Bool { get }
  var limits: Limits? { get }
  /// The model's own validation, besides `isRequired` and `limits`: each
  /// function gives a message when the value is not valid.
  var checks: [ModelFunction] { get }
  /// Whether a record nested here must be valid as well.
  var autoValidate: Bool { get }
  var json: JSON { get }
  func get(_ object: some FObject) -> Value
  /// The value, or nil when nobody knows it: its function fails, or this app
  /// cannot read what the server has. `get` then gives the default, which is
  /// not the value of this row.
  func known(_ object: some FObject) -> Value?
  func set(_ object: inout some FObject, _ value: Value)
}

/// How a property is shown (foam3's foam.u2.DisplayMode).
public enum DisplayMode: String, Sendable {
  case RW, DISABLED, RO, HIDDEN

  /// A model function answers with a DisplayMode of foam3, which has a `name`,
  /// or with that name.
  init?(json: JSON?) {
    self.init(
      rawValue: json.flatMap { String(json: $0) ?? String(json: $0["name"]) }
        ?? ""
    )
  }
}

/// What a person does with a record (foam3's foam.u2.ControllerMode).
public enum ControllerMode: Sendable { case CREATE, VIEW, EDIT }

public struct Visibility: Sendable {
  let create: DisplayMode
  let read: DisplayMode
  let update: DisplayMode
  /// Where the row itself decides. When its function fails, the mode above is
  /// used.
  let functions: [ControllerMode: ModelFunction]

  public init(
    create: DisplayMode = .RW,
    read: DisplayMode = .RO,
    update: DisplayMode = .RW,
    functions: [ControllerMode: ModelFunction] = [:]
  ) {
    self.create = create
    self.read = read
    self.update = update
    self.functions = functions
  }

  /// The model's one `visibility` for all three.
  public init(_ mode: DisplayMode) {
    self.init(create: mode, read: mode, update: mode)
  }

  public init(_ function: ModelFunction) {
    self.init(
      create: .HIDDEN,
      update: .RO,
      functions: [.CREATE: function, .VIEW: function, .EDIT: function]
    )
  }

  /// Whether every row hides it in the mode VIEW.
  public var isHiddenInView: Bool { read == .HIDDEN && functions[.VIEW] == nil }

  /// `row` is evaluated only when this mode has a function.
  public func callAsFunction<Of: FObject>(
    _ mode: ControllerMode,
    _ row: @autoclosure () -> Of
  ) -> DisplayMode {
    let usual =
      switch mode {
      case .CREATE: create
      case .VIEW: read
      case .EDIT: update
      }
    let shown =
      functions[mode].flatMap { DisplayMode(json: $0(row())) } ?? usual
    return mode == .VIEW && shown == .RW ? .RO : shown
  }
}

/// The view of a property, where the type of its value is not enough to choose
/// one.
public enum ViewSpec: Hashable, Sendable {
  case ofItsType
  case textArea(rows: Int)
  case password, email, phone, url
  /// A Date with no time.
  case day
  /// An amount of money, as a whole number of the smallest unit (foam3's
  /// UnitValue). `unitPropName` is the property of the row that has the id of
  /// the currency.
  case unitValue(unitPropName: String)
  /// Its value is the id of a row in this DAO.
  case reference(daoKey: String)
}

/// The least and the most: of characters in a text, or of a number.
public struct Limits: Hashable, Sendable {
  public let min: Double?
  public let max: Double?

  public init(min: Double? = nil, max: Double? = nil) {
    self.min = min
    self.max = max
  }
}

/// Properties and actions that belong together (foam3's
/// foam.layout.SectionAxiom). Those that the model puts in no section come
/// last.
public struct SectionAxiom<Of: FObject>: Sendable {
  public let title: String
  public let properties: [any PropertyInfo]
  public let isAvailable: ModelFunction?
  public let actions: [Action<Of>]

  public init(
    title: String = "",
    properties: [any PropertyInfo],
    isAvailable: ModelFunction? = nil,
    actions: [Action<Of>] = []
  ) {
    self.title = title
    self.properties = properties
    self.isAvailable = isAvailable
    self.actions = actions
  }
}

/// Whether a person must confirm an action before it runs (foam3's
/// confirmationRequired).
public enum Confirmation: Sendable {
  case never, always
  case when(ModelFunction)

  /// True also when the function fails: one confirmation too many does no harm.
  public func isRequired(for row: some FObject) -> Bool {
    switch self {
    case .never: false
    case .always: true
    case .when(let function): function(row)?.isTruthy ?? true
    }
  }
}

/// Something a person can do to a record: a button. Its code is the `swiftCode`
/// of the model's action.
public struct Action<Of: FObject>: Sendable {
  public let name: String
  public let label: String
  /// Whether its button is there, and whether it can be pressed.
  public let isAvailable: ModelFunction?
  public let isEnabled: ModelFunction?
  public let confirmation: Confirmation
  public let run: @Sendable (inout Of, Context) async throws -> Void

  public init(
    _ name: String,
    label: String,
    isAvailable: ModelFunction? = nil,
    isEnabled: ModelFunction? = nil,
    confirmation: Confirmation = .never,
    run: @escaping @Sendable (inout Of, Context) async throws -> Void
  ) {
    self.name = name
    self.label = label
    self.isAvailable = isAvailable
    self.isEnabled = isEnabled
    self.confirmation = confirmation
    self.run = run
  }
}

/// Why a value is not valid yet (foam3's Validation.js).
public enum Invalid: Hashable, Sendable {
  case required
  case tooShort(least: Int), tooLong(most: Int)
  case tooSmall(least: Double), tooLarge(most: Double)
  case notAnEmail
  /// A value in a nested record is not valid.
  case nested
  /// The model's own message.
  case message(String)
}

extension PropertyInfo {
  /// Whether two rows have the same value here, also when one has it set and
  /// the other by default.
  public func isSame(_ a: some FObject, _ b: some FObject) -> Bool {
    get(a) == get(b)
  }

  /// Whether the row has a stored value here, and not one that is worked out.
  public func isSet(in object: some FObject) -> Bool {
    object.instance_.storedValue(of: self) != nil
  }

  func inModelFunction(_ object: some FObject) -> JSON? {
    known(object)?.inModelFunction
  }

  /// Whether the value of this row is not known here.
  public func isUnknown(in object: some FObject) -> Bool {
    known(object) == nil
  }

  /// nil when the value is valid. The model's own message comes first.
  public func problem(in object: some FObject) -> Invalid? {
    for check in checks {
      if case .string(let message) = check(object), !message.isEmpty {
        return .message(message)
      }
    }
    // the server checks a value that could not be worked out here
    guard let given = known(object) else { return nil }
    if isRequired, given == value || given.json == "" { return .required }
    if let text = given as? String {
      if view == .email, !text.isEmpty,
        text.wholeMatch(of: /[^@\s]+@[^@\s]+\.[^@\s]+/) == nil
      {
        return .notAnEmail
      }
      // the server counts as Java does
      let length = text.utf16.count
      if let least = limits?.min, length < Int(least) {
        return .tooShort(least: Int(least))
      }
      if let most = limits?.max, length > Int(most) {
        return .tooLong(most: Int(most))
      }
    } else if let number = Double(json: given.json) {
      if let least = limits?.min, number < least {
        return .tooSmall(least: least)
      }
      if let most = limits?.max, number > most { return .tooLarge(most: most) }
    }
    return nil
  }
}
