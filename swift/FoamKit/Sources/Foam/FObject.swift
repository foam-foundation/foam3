/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// The class of a model.
public struct ClassInfo: Sendable {
  public let id: String
  public let label: String
  /// The name of many of them, over a list.
  public let plural: String
  /// Only a class that extends it can be made.
  public let isAbstract: Bool
  /// Its own id and the ids of every class that extends it.
  let instances: Set<String>

  public init(
    id: String,
    label: String,
    plural: String? = nil,
    isAbstract: Bool = false,
    instances: Set<String>
  ) {
    self.id = id
    self.label = label
    self.plural = plural ?? label + "s"
    self.isAbstract = isAbstract
    self.instances = instances
  }

  /// The permission to create, read, update or remove, as foam3's
  /// AuthorizationDAO checks it: `barn.create`, `barn.update.7`.
  public func permission(_ action: String, id: String? = nil) -> String {
    ([String(self.id.split(separator: ".").last ?? "").lowercased(), action]
      + (id.map { [$0] } ?? [])).joined(separator: ".")
  }
}

/// One property of a class: the name it travels under, its type, its value when
/// none is set, and how it is shown. A query uses it as well: `EQ(Gate.BARN_ID,
/// id)`.
public struct Property<Value: FoamValue>: PropertyInfo {
  public let name: String
  /// foam3's server writes a value under this name when the property has one.
  public let shortName: String?
  public let value: Value
  /// Works the value out from other properties, where the row has no stored
  /// value.
  public let expression: ModelFunction?
  /// Gives the value that a new row starts with. It runs when the form of the
  /// row opens. A row that code makes, `Gate { … }`, has only what the code
  /// sets.
  public let factory: ModelFunction?
  let forClass: String
  public let label: String
  public let help: String
  public let view: ViewSpec
  public let visibility: Visibility
  public let isRequired: Bool
  /// How many letters a text may have, or how large a number may be.
  public let limits: Limits?
  public let checks: [ModelFunction]
  public let autoValidate: Bool

  public init(
    _ name: String,
    shortName: String? = nil,
    of info: ClassInfo,
    value: Value,
    expression: ModelFunction? = nil,
    factory: ModelFunction? = nil,
    label: String? = nil,
    help: String = "",
    view: ViewSpec = .ofItsType,
    visibility: Visibility = Visibility(),
    isRequired: Bool = false,
    limits: Limits? = nil,
    checks: [ModelFunction] = [],
    autoValidate: Bool = false
  ) {
    self.name = name
    self.shortName = shortName
    self.forClass = info.id
    self.value = value
    self.expression = expression
    self.factory = factory
    self.label = label ?? name
    self.help = help
    self.view = view
    self.visibility = visibility
    self.isRequired = isRequired
    self.limits = limits
    self.checks = checks
    self.autoValidate = autoValidate
  }

  public func get(_ object: some FObject) -> Value { object[self] }
  public func known(_ object: some FObject) -> Value? { object.known(self) }
  public func set(_ object: inout some FObject, _ value: Value) {
    object[self] = value
  }

  public var json: JSON {
    [
      "class": "__Property__", "forClass_": .string(forClass),
      "name": .string(name)
    ]
  }
}

/// The class of an object and the values that were set, as `instance_` in
/// foam3's JS.
public struct Instance: Hashable, Sendable {
  public var cls: String
  public var values: [String: JSON]

  public init(cls: String, values: [String: JSON] = [:]) {
    self.cls = cls
    self.values = values
  }

  func storedValue(of property: some PropertyInfo) -> JSON? {
    values[property.name] ?? property.shortName.flatMap { values[$0] }
  }
}

/// An object of a FOAM model. A generated struct gives its values typed names.
/// A value that this app does not know stays in `instance_` and goes back with
/// the next save, and so does the class of a subclass.
public protocol FObject: FoamValue {
  static var classInfo: ClassInfo { get }
  static var properties: [any PropertyInfo] { get }
  /// Its properties and actions, in the groups and the order in which a person
  /// sees them.
  static var sections: [SectionAxiom<Self>] { get }
  static var relationships: [Relationship<Self>] { get }
  static var tableColumns: [any PropertyInfo] { get }
  /// The texts that a search looks in.
  static var searchColumns: [any PropertyInfo] { get }
  var instance_: Instance { get set }
  init(instance_: Instance)
  /// Its name for a person, in a list or where another row points at it.
  func toSummary() -> String
}

extension FObject {
  public static var sections: [SectionAxiom<Self>] { [] }
  public static var relationships: [Relationship<Self>] { [] }
  public static var tableColumns: [any PropertyInfo] { [] }
  public static var searchColumns: [any PropertyInfo] { [] }

  public init() { self.init(instance_: Instance(cls: Self.classInfo.id)) }

  /// `Gate { $0.name = "Back gate" }`
  public init(_ fill: (inout Self) -> Void) {
    self.init()
    fill(&self)
  }

  public init?(json: JSON) {
    guard case .object(var values) = json else { return nil }
    // foam3 leaves the class out where the property already gives it
    let cls =
      values.removeValue(forKey: "class").flatMap(String.init(json:))
      ?? Self.classInfo.id
    self.init(
      instance_: Instance(cls: cls, values: Self.withFullNames(values))
    )
  }

  /// A server writes a value under the short name of its property, and both
  /// ends of a junction have one. In the app each value has one name.
  static func withFullNames(_ values: [String: JSON]) -> [String: JSON] {
    var values = values
    for property in properties {
      guard let short = property.shortName,
        let value = values.removeValue(forKey: short)
      else { continue }
      if values[property.name] == nil { values[property.name] = value }
    }
    return values
  }

  /// The key of a row as the server or a file writes it.
  static func key(of json: JSON) -> String { Self(json: json)?.key ?? json.key }

  public var json: JSON {
    .object(
      instance_.values.merging(["class": .string(instance_.cls)]) { _, cls in
        cls
      }
    )
  }

  /// A value that could not be worked out is left out, so a function does not
  /// take the default for it.
  public var inModelFunction: JSON {
    .object(
      Dictionary(
        Self.properties.compactMap { property in
          property.inModelFunction(self).map { (property.name, $0) }
        }
      ) { first, _ in first }
    )
  }

  public subscript<Value>(property: Property<Value>) -> Value {
    get { known(property) ?? property.value }
    set {
      if let short = property.shortName { instance_.values[short] = nil }
      instance_.values[property.name] = newValue.json
    }
  }

  func known<Value>(_ property: Property<Value>) -> Value? {
    // a newer server can have a value that this app does not know, and the
    // default would be a wrong answer
    if let stored = instance_.storedValue(of: property), !stored.isNull {
      return Value(json: stored)
    }
    guard let function = property.expression else { return property.value }
    // an answer of no value, as null, is the default, as on the web. One that
    // cannot be read is not: the value is then not known
    guard let answer = function(self) else { return nil }
    return answer.isNull ? property.value : Value(json: answer)
  }

  /// Fills each property that has a `factory` and no value. foam3 runs a
  /// factory when somebody first reads the property, so what a factory reads is
  /// filled before it.
  public mutating func runFactories() {
    var started: Set<String> = []
    for property in Self.properties { fill(property, &started) }
  }

  private mutating func fill(
    _ property: some PropertyInfo,
    _ started: inout Set<String>
  ) {
    guard !property.isSet(in: self), started.insert(property.name).inserted
    else { return }
    let function = property.factory ?? property.expression
    for read in function?.properties ?? [] { fill(read, &started) }
    if let answer = property.factory?(self), !answer.isNull {
      set(property, answer)
    }
  }

  private mutating func set<P: PropertyInfo>(_ property: P, _ answer: JSON) {
    if let value = P.Value(json: answer) { property.set(&self, value) }
  }

  /// This object as a subclass, or nil when it is not one:
  /// `animal.as(Cow.self)?.milk`.
  public func `as`<Sub: FObject>(_ type: Sub.Type) -> Sub? {
    Sub.classInfo.instances.contains(instance_.cls)
      ? Sub(instance_: instance_) : nil
  }

  /// What tells this row from the others of its DAO, whatever type its id has.
  public var key: String { json.key }
  /// The id as a property of any class, for a query by a row that is only known
  /// by its key.
  public static var untypedID: Property<JSON> {
    Property("id", of: classInfo, value: .null)
  }

  public func toSummary() -> String { key }

  /// The answer of the model's own `toSummary`. Without one, the id.
  public func summary(from function: ModelFunction) -> String {
    let summary = function(self)?.text ?? ""
    return summary.isEmpty ? key : summary
  }
}

extension JSON {
  /// The key of a row as JSON. A junction has no id of its own: its two ends
  /// are its id.
  var key: String {
    self["id"].isNull
      ? self["sourceId"].text + "-" + self["targetId"].text : self["id"].text
  }
}
