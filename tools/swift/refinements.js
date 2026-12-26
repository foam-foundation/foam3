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

  const property = (refines, swiftType, swiftValue) => foam.CLASS({
    package: 'foam.swift.refines',
    name: refines.split('.').pop() + 'SwiftTypeRefinement',
    refines,
    properties: [
      {
        name: 'swiftType',
        transient: true,
        getter: typeof swiftType === 'function' ? swiftType : () => swiftType
      },
      { name: 'swiftValue', transient: true, getter: swiftValue }
    ]
  });

  const text = function() { return JSON.stringify(this.value || ''); };
  const number = function() { return String(this.value || 0); };
  const none = () => 'nil';
  const targetId = p =>
    p.of.getAxiomByName('id') || { swiftType: 'String', swiftValue: '""' };

  property('foam.lang.Property', 'JSON', () => '.null');
  property('foam.lang.String', 'String', text);
  property('foam.lang.Boolean', 'Bool', function() {
    return String(!! this.value);
  });
  property('foam.lang.Int', 'Int', number);
  property('foam.lang.Long', 'Int', number);
  property('foam.lang.Double', 'Double', number);
  property('foam.lang.Float', 'Double', number);
  property('foam.lang.Date', 'Date?', none);
  property('foam.lang.DateTime', 'Date?', none);
  property('foam.lang.StringArray', '[String]', () => '[]');
  property('foam.lang.Array', '[JSON]', () => '[]');
  property('foam.lang.FloatArray', '[Double]', () => '[]');
  property(
    'foam.lang.Enum',
    function() { return swiftName(this.of.id); },
    function() { return '.' + ( this.value || this.of.VALUES[0] ).name; }
  );
  property(
    'foam.lang.FObjectProperty',
    function() { return swiftName(this.of.id) + '?'; },
    none
  );
  property(
    'foam.lang.FObjectArray',
    function() {
      return '[' + swiftName(foam.lookup(this.of.id || this.of).id) + ']';
    },
    () => '[]'
  );
  // the value of a reference is the id of its target
  property(
    'foam.lang.Reference',
    function() { return targetId(this).swiftType; },
    function() { return targetId(this).swiftValue; }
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

module.exports = { define, swiftName, swiftTypeOf };
