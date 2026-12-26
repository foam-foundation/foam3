/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// What Swift needs to know of a FOAM property or method, with foam3's own
// names: swiftType beside javaType, swiftCode beside code and javaCode. They
// are refinements of foam.swift.refines. The older files of that package, in
// src/foam/swift, load only with the flag 'swift', which SwiftMaker does not
// use. No id here is one of theirs.

/** The class name in Swift: the last part of its id. */
const swiftName = id => id.split('.').pop();

/** A value of a property with no Swift type of its own, as Swift's `JSON`. */
function jsonLiteral(value) {
  if ( value === null ) return '.null';
  if ( typeof value === 'boolean' ) return `.bool(${value})`;
  if ( typeof value === 'string' ) return `.string(${JSON.stringify(value)})`;
  if ( Number.isFinite(value) ) {
    return `.${Number.isSafeInteger(value) ? 'int' : 'double'}(${value})`;
  }
  const isList = Array.isArray(value);
  if ( ! isList && ( ! value ||
    Object.getPrototypeOf(value) !== Object.prototype ) ) return undefined;
  const parts = Object.entries(value).map(([ key, v ]) => {
    const written = jsonLiteral(v);
    return written && ( isList ?
      written :
      `${JSON.stringify(key)}: ${written}` );
  });
  if ( parts.includes(undefined) ) return undefined;
  return isList ?
    `.array([${parts.join(', ')}])` :
    `.object([${parts.join(', ') || ':'}])`;
}

/**
 * Whether an object of any class can be in the property: its `of` is FObject,
 * or an interface. Swift has no struct for it, so it stays JSON.
 */
const isAnyObject = (foam, p) =>
  foam.lang.FObjectProperty.isInstance(p) &&
  ( p.of === foam.lang.FObject ||
    foam.lang.InterfaceModel.isInstance(p.of.model_) );

function define(foam) {
  // Some foam3 models have method bodies for the older support in
  // src/foam/swift, which do not compile here. foam3 builds a class when it is
  // first used, and the classes that are built already lost those bodies:
  // `swiftCode` was not a property of a method then. When no model of foam3 has
  // such a body, this line must go, or it throws away new ones too.
  Object
    .values(foam.UNUSED)
    .filter(m => m.id.startsWith('foam.'))
    .forEach(m =>
      ( m.methods || [] ).forEach(method => delete method.swiftCode));

  /**
   * `empty` is the Swift of a property with no `value`, and `literal` that of a
   * `value`: undefined when it cannot be written.
   */
  const property = (refines, swiftType, empty, literal = () => undefined) =>
    foam.CLASS({
      package: 'foam.swift.refines',
      name: refines.split('.').pop() + 'SwiftTypeRefinement',
      refines,
      properties: [
        {
          name: 'swiftType',
          transient: true,
          getter: typeof swiftType === 'function' ? swiftType : () => swiftType
        },
        { name: 'swiftEmpty', transient: true, getter: empty },
        {
          name: 'swiftLiteral',
          transient: true,
          getter: function() { return value => literal.call(this, value); }
        },
        {
          // null: the `value` of the property cannot be written
          name: 'swiftValue',
          transient: true,
          getter: function() {
            if ( this.value === undefined || this.value === null ) {
              return this.swiftEmpty;
            }
            const written = this.swiftLiteral(this.value);
            return written === undefined ? null : written;
          }
        }
      ]
    });

  const list = write => value => {
    const items = Array.isArray(value) ? value.map(write) : [ undefined ];
    return items.includes(undefined) ? undefined : `[${items.join(', ')}]`;
  };
  const text = v => typeof v === 'string' ? JSON.stringify(v) : undefined;
  const number = v => Number.isFinite(v) ? String(v) : undefined;
  const zero = () => '0';
  const nil = () => 'nil';
  const emptyList = () => '[]';
  const targetId = p => p.of.getAxiomByName('id') || {
    swiftType: 'String', swiftValue: '""', swiftLiteral: text
  };

  property('foam.lang.Property', 'JSON', () => '.null', jsonLiteral);
  property('foam.lang.String', 'String', () => '""', v => text(v));
  property('foam.lang.Boolean', 'Bool', () => 'false', v => String(!! v));
  property('foam.lang.Int', 'Int', zero, number);
  property('foam.lang.Long', 'Int', zero, number);
  property('foam.lang.Double', 'Double', zero, number);
  property('foam.lang.Float', 'Double', zero, number);
  property('foam.lang.Date', 'Date?', nil);
  property('foam.lang.DateTime', 'Date?', nil);
  property('foam.lang.StringArray', '[String]', emptyList, list(text));
  property('foam.lang.Array', '[JSON]', emptyList, list(jsonLiteral));
  property('foam.lang.FloatArray', '[Double]', emptyList, list(number));
  property(
    'foam.lang.Enum',
    function() { return swiftName(this.of.id); },
    function() { return '.' + this.of.VALUES[0].name; },
    value => '.' + value.name
  );
  property(
    'foam.lang.FObjectProperty',
    function() {
      return isAnyObject(foam, this) ? 'JSON' : swiftName(this.of.id) + '?';
    },
    function() { return isAnyObject(foam, this) ? '.null' : 'nil'; }
  );
  property(
    'foam.lang.FObjectArray',
    function() {
      return '[' + swiftName(foam.lookup(this.of.id || this.of).id) + ']';
    },
    emptyList,
    value => value.length ? undefined : '[]'
  );
  // the value of a reference is the id of its target
  property(
    'foam.lang.Reference',
    function() { return targetId(this).swiftType; },
    function() { return targetId(this).swiftValue; },
    function(value) { return targetId(this).swiftLiteral(value); }
  );

  foam.CLASS({
    package: 'foam.swift.refines',
    name: 'MethodSwiftCodeRefinement',
    refines: 'foam.lang.AbstractMethod',
    properties: [ {
      class: 'String',
      name: 'swiftCode',
      documentation: 'The method\'s body in Swift. A method without one is not written.'
    } ]
  });

  foam.CLASS({
    package: 'foam.swift.refines',
    name: 'ActionSwiftCodeRefinement',
    refines: 'foam.lang.Action',
    properties: [
      {
        class: 'String',
        name: 'swiftCode',
        documentation: 'What the action does, in Swift: `data` is the record and `x` the context. An action without one is not written. Its isAvailable and isEnabled run on the phone unchanged.'
      }
    ]
  });
}

const PLAIN_TYPES = {
  String: 'String',
  Boolean: 'Bool',
  Int: 'Int',
  Long: 'Int',
  Double: 'Double',
  DateTime: 'Date?',
  Void: 'Void'
};

/**
 * The Swift type of a method's argument or answer: 'Boolean' -> Bool,
 * 'a.b.Gate[]' -> [Gate].
 */
function swiftTypeOf(type) {
  type = String(type && type.id || type || 'Void');
  if ( type.endsWith('[]') ) return '[' + swiftTypeOf(type.slice(0, -2)) + ']';
  return PLAIN_TYPES[type] || swiftName(type);
}

module.exports = { define, isAnyObject, swiftName, swiftTypeOf };
