/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// node --test tools/swift/modelFunctions.test.js
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const { isDeepStrictEqual } = require('node:util');
const { loadFoam } = require('./testFoam');
const { define } = require('./refinements');
const { travels } = require('./names');
const { modelFunctions } = require('./modelFunctions');

const foam = loadFoam();
define(foam);

/**
 * Runs the script of the functions as the phone does: nothing of Node or of
 * FOAM is there.
 */
function phone(functions) {
  const js = vm.createContext({});
  vm.runInContext(functions.script, js);
  return (name, row) =>
    JSON.parse(js.callModelFunction(name, JSON.stringify(row)));
}

foam.ENUM({
  package: 'test.functions',
  name: 'Kind',
  properties: [ { class: 'Boolean', name: 'hasEnd' } ],
  values: [
    { name: 'DAY', label: 'Day' },
    { name: 'SPAN', label: 'Span', hasEnd: true }
  ],
  methods: [ function isLong() { return this.hasEnd; } ]
});
foam.CLASS({
  package: 'test.functions',
  name: 'Plan',
  requires: [ 'test.functions.Kind as Sort' ],
  sections: [ {
    name: 'more',
    isAvailable: function(kind) { return kind === this.Sort.SPAN; }
  } ],
  constants: {
    LONGEST: 10,
    SAFE: /^[a-z]+$/,
    FORMS: [ /^a/, /^b/ ],
    MOST: Infinity
  },
  messages: [
    { name: 'BACKWARDS', message: 'It ends before it starts' },
    { name: 'NO_NAME', message: 'Give it a name' }
  ],
  static: [ {
    name: 'isSafe',
    code: function(name) { return this.SAFE.test(name); }
  } ],
  properties: [
    {
      class: 'String',
      name: 'name',
      validationPredicates: [ { query: 'name!=""', errorMessage: 'NO_NAME' } ]
    },
    {
      class: 'Enum',
      of: 'test.functions.Kind',
      name: 'kind'
    },
    { class: 'DateTime', name: 'start' },
    {
      class: 'DateTime',
      name: 'end',
      visibility: function(kind) {
        return kind.hasEnd ?
          foam.u2.DisplayMode.RW :
          foam.u2.DisplayMode.HIDDEN;
      },
      validateObj: function(end, start) {
        if ( this.isBackwards(end) ) return this.BACKWARDS;
      }
    },
    {
      class: 'Int',
      name: 'days',
      validateObj: function(days) {
        var most = test.functions.Plan.LONGEST;
        return days > most ? 'At most ' + most : '';
      }
    },
    {
      class: 'String',
      name: 'now',
      transient: true
    },
    {
      class: 'String',
      name: 'late',
      visibility: async function(kind) { return null; }
    },
    {
      class: 'String',
      name: 'odd',
      validateObj: function(now) { return now; }
    },
    {
      class: 'String',
      name: 'far',
      validateObj: function(name) { return fetchSomething(name); }
    },
    {
      class: 'Int',
      name: 'length',
      transient: true,
      expression: function(start, end) {
        return this.isBackwards(end) || ! end ? 0 : ( end - start ) / 86400000;
      }
    },
    {
      class: 'Enum',
      of: 'test.functions.Kind',
      name: 'usual',
      expression: function(length) {
        return length > 1 ? this.Sort.SPAN : this.Sort.DAY;
      }
    },
    {
      class: 'DateTime',
      name: 'middle',
      transient: true,
      getter: function() {
        return this.end &&
          this.start &&
          new Date(( + this.start + + this.end ) / 2);
      }
    },
    {
      class: 'String',
      name: 'hen',
      transient: true,
      expression: function(egg) { return egg; }
    },
    {
      class: 'String',
      name: 'egg',
      transient: true,
      expression: function(hen) { return hen; }
    },
    {
      class: 'String',
      name: 'whole',
      expression: function(name) { return JSON.stringify(this); }
    },
    {
      class: 'String',
      name: 'soon',
      transient: true,
      expression: function(__context__) { return 'x'; }
    },
    {
      class: 'Boolean',
      name: 'isLong',
      expression: function(days, name) { return days && name; }
    },
    {
      class: 'Int',
      name: 'half',
      expression: function(days) { return days / 2; }
    },
    {
      class: 'FObjectProperty',
      of: 'test.functions.Plan',
      name: 'next',
      transient: true,
      expression: function(name) { return { name: name + 'x' }; }
    }
  ],
  methods: [
    function isBackwards(end) {
      return !! end && !! this.start && end < this.start;
    }
  ]
});

const Plan = foam.lookup('test.functions.Plan'),
      warnings = [],
      functions = modelFunctions(foam, warning => warnings.push(warning)),
      ofPlan = functions.of(Plan);
const property = name => Plan.getAxiomByName(name);
const written = {
  end: ofPlan.write(
    'end.visibility',
    property('end').visibility
  ), backwards: ofPlan.writeChecks(
    property('end')
  ), name: ofPlan.writeChecks(
    property('name')
  ), days: ofPlan.writeChecks(property('days')),
  more: ofPlan.write(
    'more.isAvailable',
    Plan.getAxiomByName('more').isAvailable
  ), safe: ofPlan.write('safe', function(name) {
    return this.cls_.isSafe(name);
  }),
  self: ofPlan.write('self', function(start, end) {
    var self = this;
    if ( self.isBackwards(end) ) return self.BACKWARDS;
  }), text: ofPlan.write('text', function(kind) { return kind == 'SPAN'; }),
  forms: ofPlan.write('forms', function(name) {
    return this.FORMS.some(function(f) { return f.test(name); });
  }), most: ofPlan.write('most', function(days) { return days > this.MOST; }),
  method: ofPlan.write('method', function(kind) {
    return kind.isLong();
  }), ofThis: ofPlan.write('ofThis', function(kind) {
    return this.kind.isLong();
  }),
  length: ofPlan.workOut(
    property('length')
  ), usual: ofPlan.workOut(
    property('usual')
  ), middle: ofPlan.workOut(
    property('middle')
  ), whole: ofPlan.workOut(property('whole')),
  isLong: ofPlan.workOut(
    property('isLong')
  ), half: ofPlan.workOut(
    property('half')
  ), next: ofPlan.workOut(property('next')),
  long: ofPlan.write('long', function(length) {
    return length > 7;
  }), late: ofPlan.write(
    'late.visibility',
    property('late').visibility
  ), odd: ofPlan.writeChecks(
    property('odd')
  ), far: ofPlan.writeChecks(property('far'))
};
const call = phone(functions),
      DAY = { class: 'test.functions.Kind', ordinal: 0 },
      SPAN = { class: 'test.functions.Kind', ordinal: 1 },
      at = value => ({ class: '__Timestamp__', value });
const P = 'test.functions.Plan.';

test('a function names the properties that it reads, itself or through a method', () => {
  assert.equal(
    written.end,
    `ModelFunction("${P}end.visibility", in: .model, reads: [KIND])`
  );
  assert.deepEqual(written.backwards, [
    `ModelFunction("${P}end.validateObj", in: .model, reads: [START, END])`
  ]);
});

test('an enum, a message, a constant, a date and a helper are there', () => {
  assert.deepEqual(
    [ SPAN, DAY ].map(kind => call(P + 'end.visibility', { kind }).name),
    [ 'RW', 'HIDDEN' ]
  );
  assert.equal(
    call(P + 'end.validateObj', { start: at(9), end: at(2) }),
    'It ends before it starts'
  );
  assert.equal(call(P + 'end.validateObj', { start: at(2), end: at(9) }), null);
  assert.equal(call(P + 'days.validateObj', { days: 11 }), 'At most 10');
  assert.equal(call(P + 'days.validateObj', { days: 10 }), '');
  assert.deepEqual(
    [ SPAN, DAY ].map(kind => call(P + 'more.isAvailable', { kind })),
    [ true, false ]
  );
  assert.deepEqual(
    [ 'barn', 'barn; rm' ].map(name => call(P + 'safe', { name })),
    [ true, false ]
  );
});

test('a function may give `this` a name, and compare an enum with its name', () => {
  assert.equal(
    written.self,
    `ModelFunction("${P}self", in: .model, reads: [START, END])`
  );
  assert.equal(
    call(P + 'self', { start: at(9), end: at(2) }),
    'It ends before it starts'
  );
  assert.deepEqual(
    [ SPAN, DAY ].map(kind => call(P + 'text', { kind })),
    [ true, false ]
  );
});

test('a constant arrives as it is: a list of patterns, a number without an end', () => {
  assert.deepEqual(
    [ 'barn', 'hay' ].map(name => call(P + 'forms', { name })),
    [ true, false ]
  );
  assert.equal(call(P + 'most', { days: 5 }), false);
});

test('a query of foam3 is a function too', () => {
  assert.equal(
    call(P + 'name.validationPredicates', { name: '' }),
    'Give it a name'
  );
  assert.equal(call(P + 'name.validationPredicates', { name: 'Hay' }), null);
});

const D = 86400000;

test('a property is worked out from others, and from one that is worked out itself', () => {
  assert.equal(
    written.length,
    `ModelFunction("${P}length.expression", in: .model, reads: [START, END])`
  );
  assert.equal(
    written.usual,
    `ModelFunction("${P}usual.expression", in: .model, reads: [LENGTH])`
  );
  assert.equal(
    written.long,
    `ModelFunction("${P}long", in: .model, reads: [LENGTH])`
  );
  assert.equal(
    call(P + 'length.expression', { start: at(0), end: at(3 * D) }),
    3
  );
  assert.deepEqual(call(P + 'usual.expression', { length: 3 }), {
    ...SPAN,
    name: 'SPAN'
  });
  assert.deepEqual(
    call(P + 'middle.getter', { start: at(0), end: at(4 * D) }),
    at(2 * D)
  );
  assert.equal(call(P + 'middle.getter', { start: null, end: null }), null);
});

test('an answer has the type of its property', () => {
  assert.deepEqual(
    [ 'barn', '' ].map(name =>
      call(P + 'isLong.expression', { days: 7, name })),
    [ true, false ]
  );
  assert.equal(call(P + 'half.expression', { days: 5 }), 2);
});

test('a function that is not written takes nothing from one that is', () => {
  foam.CLASS({
    package: 'test.functions',
    name: 'Fence',
    properties: [
      {
        class: 'Enum',
        of: 'test.functions.Kind',
        name: 'kind'
      },
      { class: 'String', name: 'gone', transient: true },
      {
        class: 'String',
        name: 'hint',
        expression: function(size, gone) { return size + gone; }
      },
      {
        class: 'String',
        name: 'size',
        expression: function(kind) {
          return kind.hasEnd ? 'long' : this.shorter();
        }
      }
    ],
    methods: [ function shorter() { return 'short'; } ]
  });
  const Fence = foam.lookup('test.functions.Fence'),
        own = modelFunctions(foam, () => {}),
        of = own.of(Fence);
  assert.equal(of.workOut(Fence.getAxiomByName('hint')), null);
  assert.ok(of.workOut(Fence.getAxiomByName('size')));
  assert.deepEqual(
    [ SPAN, DAY ].map(kind => phone(own)(
      'test.functions.Fence.size.expression',
      { kind }
    )),
    [ 'long', 'short' ]
  );
});

test('a property that the phone cannot work out is there only when it travels', () => {
  const there = ofPlan.properties.map(p => p.name);
  assert.deepEqual(
    [ 'length', 'middle', 'whole', 'hen', 'egg', 'soon', 'next' ].map(
      name => there.includes(name)
    ),
    [ true, true, true, false, false, false, false ]
  );
  assert.equal(written.whole, null);
  [
    /whole.*it uses `this` in a way that the phone cannot follow/,
    /hen.*it reads the property `egg`/,
    /egg.*it reads itself/,
    /soon.*it reads `__context__`, which is not a property/,
    /next.*its value is a whole object/
  ].forEach(
    why => assert.ok(warnings.some(warning => why.test(warning)), String(why))
  );
});

test('a function that the phone cannot run is not written, and the build warns why', () => {
  assert.deepEqual(
    [ written.late, written.odd, written.far, written.method, written.ofThis ],
    [ null, [], [], null, null ]
  );
  [
    /method.*it uses kind\.isLong/,
    /late.*it is async/,
    /odd.*it reads the property `now`, which the phone does not have/,
    /far.*it uses fetchSomething/
  ].forEach(
    why => assert.ok(warnings.some(warning => why.test(warning)), String(why))
  );
});

test('a function that reads nothing is replaced with its result', () => {
  assert.equal(ofPlan.settle(function() { return true; }), true);
  const late = function() { return Date.now(); };
  assert.equal(ofPlan.settle(late), late);
});

foam.CLASS({
  package: 'test.functions',
  name: 'Tack',
  constants: { BAD: 'Bad' },
  properties: [
    { class: 'String', name: 'name' },
    { class: 'Int', name: 'minBalance' },
    { class: 'Int', name: 'limit' },
    { class: 'Enum', of: 'test.functions.Kind', name: 'kind' }
  ],
  methods: [ function isBare() { return ! this.name; } ]
});
const Tack = foam.lookup('test.functions.Tack');

test('a function that uses `this` in a way that cannot be followed is not written', () => {
  const warned = [],
        own = modelFunctions(foam, warning => warned.push(warning)),
        of = own.of(Tack),
        lost = [
          function(name) { const { BAD } = this; if ( ! name ) return BAD; },
          function(name) { var key = 'BAD'; if ( ! name ) return this[key]; },
          function(name) {
            var self;
            self = this;
            if ( ! name ) return self.BAD;
          },
          function(name) { var BAD; ({ BAD } = this); return BAD; },
          function(name) {
            var self = this;
            self = self || {};
            return self.BAD;
          },
          function(name) { var self = name ? this : {}; return self.BAD; },
          function(name) {
            return [ this ].map(function(t) { return t.BAD; });
          },
          function(name) { return Object.keys(this); },
          function(name) { return String.call(this, name); },
          function(kind) { const { isLong } = kind; return isLong; },
          function(kind) { var key = 'isLong'; return this.kind[key]; },
          function(kind) { var k; k = this.kind; return k.isLong; }
        ];
  lost.forEach((code, i) =>
    assert.equal(of.write('lost' + i, code), null, String(code)));
  assert.equal(warned.length, lost.length, warned.join('\n'));
});

test('`this` may go to a function whose code is read as well', () => {
  const warned = [],
        own = modelFunctions(foam, warning => warned.push(warning)),
        of = own.of(Tack),
        followed = [
          function(name) { return this.isBare.call(this); },
          function(name) {
            return [ 1 ].some(function() { return ! this.name; }, this);
          },
          function(name) {
            return [ 1 ].some(function() { return ! this.name; }.bind(this));
          },
          function(name) { var a = this, b = a; return ! b.name; }
        ];
  followed.forEach((code, i) => of.write('followed' + i, code));
  assert.deepEqual(warned, []);
  const call = phone(own);
  followed.forEach((code, i) => assert.equal(
    call('test.functions.Tack.followed' + i, { name: '' }),
    true,
    String(code)
  ));
});

test('a query keeps a property with a capital A or B in its name', () => {
  foam.CLASS({
    package: 'test.functions',
    name: 'Account',
    messages: [ { name: 'LOW', message: 'Low' } ],
    properties: [
      { class: 'Int', name: 'minBalance' },
      { class: 'Int', name: 'maxAmount' },
      {
        class: 'Int',
        name: 'limit',
        validationPredicates: [
          { query: 'minBalance<limit', errorMessage: 'LOW' },
          { query: 'maxAmount>minBalance', errorMessage: 'LOW' }
        ]
      }
    ]
  });
  const warned = [],
        own = modelFunctions(foam, warning => warned.push(warning)),
        Account = foam.lookup('test.functions.Account');
  own.of(Account).writeChecks(Account.getAxiomByName('limit'));
  assert.deepEqual(warned, []);
  const call = phone(own),
        row = { minBalance: 5, maxAmount: 9, limit: 3 };
  assert.equal(
    call('test.functions.Account.limit.validationPredicates', row),
    'Low'
  );
  assert.equal(
    call('test.functions.Account.limit.validationPredicates1', row),
    null
  );
});

foam.CLASS({
  package: 'test.functions',
  name: 'Ticket',
  imports: [ 'planDAO' ],
  requires: [ 'test.functions.Kind', 'test.functions.Plan' ],
  messages: [ { name: 'UNTITLED', message: 'Untitled' } ],
  properties: [
    {
      class: 'String',
      name: 'title',
      factory: function() { return this.UNTITLED; }
    },
    {
      class: 'String',
      name: 'heading',
      factory: function() { return this.title + '!'; }
    },
    {
      class: 'Enum',
      of: 'test.functions.Kind',
      name: 'kind',
      factory: function() { return this.Kind.SPAN; }
    },
    { class: 'Int', name: 'count', factory: function() { return 7 / 2; } },
    {
      class: 'DateTime',
      name: 'at',
      factory: function() { return new Date(5); }
    },
    {
      class: 'Date',
      name: 'day',
      factory: function() { return new Date(2026, 11, 25, 23, 30); }
    },
    { class: 'StringArray', name: 'tags' },
    {
      class: 'String',
      name: 'plan',
      factory: function() { return this.planDAO.of.id; }
    },
    {
      class: 'String',
      name: 'user',
      factory: function() { return this.__context__.user.name; }
    },
    {
      class: 'String',
      name: 'made',
      factory: function() { return this.makeName(); }
    },
    {
      class: 'String',
      name: 'given',
      factory: function(prop) { return prop.name; }
    },
    {
      class: 'String',
      name: 'again',
      factory: function() { return this.again || 'x'; }
    },
    {
      class: 'FObjectProperty',
      of: 'test.functions.Plan',
      name: 'first',
      factory: function() { return this.Plan.create(); }
    },
    {
      class: 'String',
      name: 'token',
      factory: function() { return foam.uuid.randomGUID(); }
    },
    {
      class: 'String',
      name: 'here',
      transient: true,
      factory: function() { return this.planDAO; }
    },
    {
      class: 'String',
      name: 'badge',
      factory: function() { return this.user + '!'; }
    },
    {
      class: 'String',
      name: 'shout',
      expression: function(user) { return user.toUpperCase(); }
    },
    {
      class: 'String',
      name: 'loud',
      factory: function() { return this.shout; }
    }
  ],
  methods: [ function makeName() { return 'Ticket'; } ]
});

test('a factory runs on the phone when it needs only the values of the row, and the build warns of any other', () => {
  const said = [],
        functions = modelFunctions(foam, warning => said.push(warning)),
        cls = foam.lookup('test.functions.Ticket'),
        of = functions.of(cls),
        written = name => of.writeFactory(cls.getAxiomByName(name));
  assert.match(
    written('heading'),
    /^ModelFunction\("test\.functions\.Ticket\.heading\.factory", in: \.model, reads: \[TITLE\]\)$/
  );
  const answers = { title: 'Untitled', count: 3 };
  [ 'title', 'kind', 'count', 'at', 'day' ].forEach(name =>
    assert.ok(written(name), name));
  const call = phone(functions),
        ask = (name, row = {}) =>
          call(`test.functions.Ticket.${name}.factory`, row);
  Object.entries(answers).forEach(([ name, answer ]) =>
    assert.equal(ask(name), answer));
  assert.equal(ask('heading', { title: 'Roof' }), 'Roof!');
  assert.equal(ask('kind').name, 'SPAN');
  assert.equal(ask('at').value, 5);
  assert.equal(
    ask('day').value,
    foam.lookup('test.functions.Ticket').create().day.getTime(),
    'the day of the person, at noon in Greenwich, as in FOAM'
  );

  assert.equal(written('tags'), null, 'only its class has a factory');
  assert.equal(written('here'), null, 'the phone does not have it');
  assert.deepEqual(said, []);
  [
    'plan', 'user', 'made', 'given', 'again', 'first', 'token', 'badge', 'loud'
  ].forEach(name => assert.equal(written(name), null, name));
  const why = name => said.find(warning =>
    warning.startsWith(`test.functions.Ticket.${name}.factory: `));
  assert.match(why('plan'), /planDAO/);
  assert.match(why('user'), /__context__/);
  assert.match(why('made'), /it calls the method `makeName`/);
  assert.match(why('given'), /it has an argument/);
  assert.match(why('again'), /it reads itself/);
  assert.match(why('first'), /its value is a whole object/);
  assert.match(why('token'), /crypto/);
  assert.match(why('badge'), /`user`, whose own factory the phone cannot run/);
  assert.match(why('loud'), /`shout`, whose own factory the phone cannot run/);
  assert.equal(said.length, 9);
});

// ---- every function of some models, in FOAM and on the phone, with the same
// rows

foam.ENUM({
  package: 'test.farm',
  name: 'State',
  values: [
    { name: 'OPEN', label: 'Open' },
    { name: 'CLOSED', label: 'Closed' }
  ]
});
foam.CLASS({
  package: 'test.farm',
  name: 'Barn',
  requires: [ 'test.farm.State' ],
  sections: [ {
    name: 'closing',
    isAvailable: function(state) { return state === this.State.CLOSED; }
  } ],
  messages: [ {
    name: 'TOO_MANY',
    message: 'There are more horses than stalls.'
  } ],
  properties: [
    {
      class: 'String',
      name: 'id'
    },
    { class: 'String', name: 'name' },
    { class: 'String', name: 'town' },
    { class: 'Enum', of: 'test.farm.State', name: 'state' },
    {
      class: 'Int',
      name: 'stalls'
    },
    {
      class: 'Int',
      name: 'horses',
      validateObj: function(horses, stalls) {
        return horses > stalls ? this.TOO_MANY : '';
      }
    },
    {
      class: 'Int',
      name: 'freeStalls',
      transient: true,
      expression: function(stalls, horses) { return stalls - horses; }
    },
    {
      class: 'Boolean',
      name: 'isFull',
      transient: true,
      expression: function(freeStalls) { return freeStalls <= 0; }
    },
    {
      class: 'String',
      name: 'label',
      getter: function() {
        return this.town ? this.name + ', ' + this.town : this.name;
      }
    },
    {
      class: 'DateTime',
      name: 'built'
    },
    {
      class: 'String',
      name: 'reason',
      visibility: function(state, isFull) {
        return state === this.State.CLOSED || isFull ?
          foam.u2.DisplayMode.RW :
          foam.u2.DisplayMode.HIDDEN;
      }
    }
  ],
  methods: [
    function toSummary() { return this.name || this.town || 'Barn ' + this.id; }
  ],
  actions: [
    {
      name: 'close',
      code: function() {},
      isAvailable: function(state) { return state === this.State.OPEN; },
      isEnabled: function(horses) { return ! horses; },
      confirmationRequired: function(built) { return !! built; }
    }
  ]
});

const unwritten = [],
      all = modelFunctions(foam, warning => unwritten.push(warning));

const inModelFunction = v => {
  if ( v === undefined || v === null ) return null;
  if ( v instanceof Date ) return at(v.getTime());
  if ( Array.isArray(v) ) return v.map(inModelFunction);
  if ( ! v.cls_ ) return v;
  return v.cls_.VALUES ?
    { class: v.cls_.id, ordinal: v.ordinal } :
    Object.fromEntries(
      all.propertiesOf(v.cls_).map(p => [
        p.name,
        inModelFunction(valueOf(v, p))
      ])
    );
};
// a value that is not set, and that the phone cannot work out, is the usual one
const valueOf = (row, p) =>
  row.hasOwnProperty(p.name) || all.of(row.cls_).workOut(p) ?
    p.f(row) :
    [ 'Array', 'FObjectArray', 'StringArray' ].some(c =>
      foam.lang[c].isInstance(p)) ?
      [] :
      foam.lang.Enum.isInstance(p) ? p.f(row) : p.value;

// a row that is made with no app lacks the imports of its class: FOAM's own
// switch keeps it from saying so each time
const alone = foam.__context__.createSubContext({
  __DO_NOT_WARN_MISSING_CONTEXT_VALUE__: true
});

/**
 * Some values that a property can have, the usual one first. `texts` are the
 * texts in the code of the function, such as 'VERIFIED'.
 */
function samples(p, texts) {
  const of = p.of && foam.lookup(p.of.id || p.of, true),
        is = name => foam.lang[name].isInstance(p);
  if ( is('Enum') ) return of.VALUES;
  if ( is('Boolean') ) return [ false, true ];
  if ( is('Int') || is('Long') || is('Float') || is('Double') ) {
    return [ 0, 1, 7, 150, -3 ];
  }
  if ( is('Date') || is('DateTime') ) {
    return [
      undefined,
      new Date(2026, 0, 2, 12),
      new Date(2026, 5, 9, 12),
      new Date(2199, 0, 1)
    ];
  }
  if ( is('FObjectProperty') ) {
    return [
      undefined,
      of && ! of.model_.abstract ? of.create(null, alone) : undefined
    ];
  }
  if ( is('FObjectArray') ) {
    return [
      [],
      of && ! of.model_.abstract ?
        [ of.create(null, alone), of.create(null, alone) ] :
        []
    ];
  }
  if ( is('StringArray') ) return [ [], [ 'hay' ] ];
  return is('String') || is('Reference') ?
    [ '', 'hay', 'ana@example.com', '-b..c', ' ', ...texts ] :
    [ undefined ];
}

// a value has the type of its property on the phone; in FOAM's JavaScript it is
// what the function gave
const typed = (p, v) => foam.lang.Boolean.isInstance(p) ? !! v : v;

// an answer as JSON has it, and an enum without its name
const answerOf = value => JSON.parse(
  JSON.stringify(inModelFunction(value)),
  (_, v) =>
    v && v.ordinal !== undefined ? { class: v.class, ordinal: v.ordinal } : v
);

test('each function answers on the phone as it does in FOAM', () => {
  const differing = [], ids = [ 'test.farm.Barn', 'foam.core.auth.User' ];
  const called = [];
  let workedOut = 0;
  for ( const cls of ids.map(id => foam.lookup(id)) ) {
    const of = all.of(cls),
          add = (name, code) => {
            if ( typeof of.settle(code) === 'function' &&
              of.write(name, code) ) {
              called.push({ cls, name, code });
            }
          };
    cls.getAxiomsByClass(foam.lang.Property).forEach(p => {
      if ( of.workOut(
        p
      ) ) {
        workedOut++;
        called.push({
          cls,
          of: p,
          name: `${p.name}.${p.hasOwnProperty('getter') ? 'getter' : 'expression'}`,
          code: p.hasOwnProperty('getter') ? p.getter : p.expression
        });
      }
      if ( ! of.properties.includes(p) ) return;
      [
        'visibility',
        'createVisibility',
        'readVisibility',
        'updateVisibility'
      ].forEach(
        mode => add(`${p.name}.${mode}`, p[mode])
      );
      if ( ! of.writeChecks(p).length ) return;
      if ( typeof p.validateObj === 'function' ) {
        called.push({
          cls,
          name: p.name + '.validateObj',
          code: p.validateObj
        });
      }
      p.validationPredicates.forEach((v, i) => called.push({
        cls,
        name: `${p.name}.validationPredicates${i || ''}`,
        code: function() { return v.jsFunc.call(p, this); },
        args: []
      }));
    });
    const summary = cls.getAxiomByName('toSummary');
    if ( ! summary.swiftCode &&
      summary !== foam.lang.FObject.getAxiomByName('toSummary') ) {
      add('toSummary', summary.code);
    }
    cls.getAxiomsByClass(foam.lang.Action).forEach(a => [
      'isAvailable',
      'isEnabled',
      'confirmationRequired'
    ].forEach(
      which => add(`${a.name}.${which}`, a[which])
    ));
  }
  const call = phone(all);
  let next = 7, rows = 0;
  const pick = list => list[( next = next * 48271 % 2147483647 ) % list.length];
  const answers = new Map();
  for ( const { cls, name, code, of, args = foam.Function.argNames(code) } of called ) {
    const texts = [ ...String(code).matchAll(/'([^'\\]+)'/g) ].map(m => m[1]),
          given = new Set();
    answers.set(`${cls.id}.${name}`, given);
    for ( let i = 0 ; i < 60 ; i++ ) {
      const row = cls.create(null, alone);
      const properties = cls.getAxiomsByClass(foam.lang.Property).filter(
        travels
      );
      if ( i ) {
        properties.forEach(p => {
          try {
            const value = pick(samples(p, texts));
            if ( value !== undefined ) row[p.name] = value;
          } catch (e) { /* a setter that wants more */ }
        });
      }
      let inFoam, onPhone;
      try {
        inFoam = answerOf(typed(of, code.apply(row, args.map(a => row[a]))));
      } catch (e) { continue; }
      try {
        onPhone = answerOf(call(`${cls.id}.${name}`, inModelFunction(row)));
      } catch (e) { onPhone = e.message; }
      rows++;
      given.add(JSON.stringify(inFoam));
      if ( ! isDeepStrictEqual(
        inFoam,
        onPhone
      ) ) {
        differing.push(
          `${cls.id}.${name}: FOAM ${JSON.stringify(inFoam)}, phone ${JSON.stringify(onPhone)}, for ${JSON.stringify(inModelFunction(row)).slice(0, 300)}`
        );
        break;
      }
    }
  }
  const same = [ ...answers ].filter(([ , given ]) => given.size === 1);
  process.stdout.write(
    `# ${same.length} functions gave one answer only: ${same.map(([ name ]) => name).join(', ')}\n`
  );
  process.stdout.write(
    `# ${called.length} functions, ${workedOut} of them work a property out, ${rows} rows, ${unwritten.length} that the phone cannot run\n${unwritten.map(w => '#   ' + w).join('\n')}\n`
  );
  assert.deepEqual(differing, []);
  assert.deepEqual(
    [ ...answers ]
      .filter(([ , given ]) => ! given.size)
      .map(([ name ]) => name),
    [],
    'each function was called'
  );
  assert.equal(answers.get('test.farm.Barn.isFull.expression').size, 2);
  assert.ok(answers.get('test.farm.Barn.toSummary').size > 4);
  assert.ok(
    called.length > 10 &&
    workedOut >= 3 &&
    rows > 500 &&
    called.some(f => f.cls.id === 'foam.core.auth.User')
  );
});
