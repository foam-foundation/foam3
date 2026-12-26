/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/// Gives a new row the next number for its id (foam3's
/// foam.dao.SequenceNumberDAO). The first number follows the highest one in
/// the delegate.
public struct SequenceNumberDAO<Of: FObject>: ProxyDAO {
  public var delegate: any DAO<Of>
  let property: any PropertyInfo
  private let sequence = Sequence()

  /// - property: the property that gets the number; without it, the id.
  public init(delegate: any DAO<Of>, property: Property<Int>? = nil) {
    self.delegate = delegate
    self.property = property ?? Of.untypedID
  }

  @discardableResult
  public func put(_ object: Of) async throws -> Of {
    var object = object
    let number = property.f(object)
    if number.isUnset {
      let next = try await sequence.next { [delegate, property] in
        try await delegate.select(Max<Of, Int>(arg1: property)).value ?? 0
      }
      object.instance_.values[property.name] = .int(next)
    } else if let number = Int(json: number) {
      await sequence.saw(number)
    }
    return try await delegate.put(object)
  }

  private actor Sequence {
    /// The highest number that was given or seen; nil until the delegate was
    /// asked for its own.
    private var highest: Int?
    private var seen = 0

    func next(_ inDelegate: @Sendable () async throws -> Int) async throws
      -> Int
    {
      if highest == nil {
        let found = try await inDelegate()
        // another new row can have asked meanwhile
        highest = highest ?? found
      }
      let next = max(highest ?? 0, seen) + 1
      highest = next
      return next
    }

    func saw(_ number: Int) { seen = max(seen, number) }
  }
}

/// Gives a new row a random text for its id (foam3's foam.dao.GUIDDAO).
public struct GUIDDAO<Of: FObject>: ProxyDAO {
  public var delegate: any DAO<Of>

  public init(delegate: any DAO<Of>) { self.delegate = delegate }

  @discardableResult
  public func put(_ object: Of) async throws -> Of {
    var object = object
    if Of.untypedID.f(object).isUnset {
      object[Of.untypedID] = .string(randomGUID())
    }
    return try await delegate.put(object)
  }
}
