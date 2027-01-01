/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// node --test tools/swift/generate.test.js
const fs = require('node:fs');
const os = require('node:os');
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { loadFoam, root } = require('./testFoam');
const { define, swiftTypeOf } = require('./refinements');
const { parseColor, daoClass, spaces } = require('./sources');
const { writeSpaces } = require('./writer');
const { generate, stale, update } = require('./generate');

const foam = loadFoam();
define(foam);

foam.ENUM({
  package: 'test.swift',
  name: 'Mood',
  properties: [ { class: 'String', name: 'sign' } ],
  values: [
    { name: 'CALM', label: 'Calm', sign: ':)' },
    { name: 'CROSS', label: 'Cross "x"' }
  ]
});
foam.CLASS({
  package: 'test.swift',
  name: 'Note',
  documentation: 'A note on a\n row. More words.',
  properties: [
    {
      class: 'Long',
      name: 'id'
    },
    {
      class: 'String',
      name: 'text',
      shortName: 't',
      value: 'a "b"',
      documentation: 'What a groom writes, e.g. "Oats, i.e. feed". More words.'
    },
    { class: 'Enum', of: 'test.swift.Mood', name: 'mood', value: 'CROSS' },
    {
      class: 'Reference',
      of: 'test.swift.Note',
      name: 'default',
      value: 0,
      targetDAOKey: 'noteDAO'
    },
    {
      class: 'FObjectArray',
      of: 'test.swift.Place',
      name: 'places',
      autoValidate: true
    },
    { class: 'Boolean', name: 'open', transient: true },
    {
      class: 'Reference',
      of: 'test.swift.Note',
      name: 'signedFor',
      writePermissionRequired: true
    },
    {
      class: 'Reference',
      of: 'test.swift.Note',
      name: 'shownFor',
      networkTransient: true,
      expression: function(id) { return id; }
    }
  ],
  methods: [
    function toSummary() { return this.text; },
    {
      name: 'isAt',
      type: 'Boolean',
      args: 'String where, Int n',
      code: function() {},
      swiftCode: 'text == `where` && n > 0'
    },
    { name: 'onlyInJS', code: function() {} }
  ]
});
foam.CLASS({
  package: 'test.swift',
  name: 'Place',
  abstract: true,
  properties: [ { class: 'DateTime', name: 'at' } ]
});
foam.CLASS({
  package: 'test.swift',
  name: 'Form',
  plural: 'Forms to fill',
  tableColumns: [
    'title',
    'day',
    'noSuch'
  ],
  sections: [
    { name: 'last', title: 'Last', order: 2 },
    { name: 'first', title: 'First', order: 1 }
  ],
  properties: [
    {
      class: 'String',
      name: 'title',
      label: 'Name',
      help: 'Say "it"',
      required: true,
      minLength: 2,
      maxLength: 80,
      section: 'last'
    },
    {
      class: 'String',
      name: 'body',
      view: { class: 'foam.u2.tag.TextArea', rows: 3 },
      section: 'first',
      order: 2
    },
    { class: 'Date', name: 'day', section: 'first', order: 1 },
    {
      class: 'Int',
      name: 'count',
      min: 1,
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      class: 'String',
      name: 'locked',
      visibility: 'RO',
      createVisibility: 'HIDDEN'
    },
    {
      class: 'String',
      name: 'byFunction',
      updateVisibility: function(count) {
        return count ? foam.u2.DisplayMode.RW : foam.u2.DisplayMode.HIDDEN;
      }
    },
    {
      class: 'String',
      name: 'byAll',
      visibility: function(count) { return foam.u2.DisplayMode.RW; },
      validateObj: function(byAll) { return byAll ? 'No' : ''; }
    },
    { class: 'String', name: 'later', visibility: async function(count) {} },
    {
      class: 'String',
      name: 'secret',
      readPermissionRequired: true
    },
    {
      class: 'String',
      name: 'guarded',
      writePermissionRequired: true
    },
    { class: 'String', name: 'inner', hidden: true },
    {
      class: 'String',
      name: 'id'
    },
    {
      class: 'Reference',
      of: 'test.swift.Note',
      name: 'noteId',
      targetDAOKey: 'noteDAO'
    },
    {
      class: 'Reference',
      of: 'test.swift.Note',
      name: 'otherId',
      label: 'Other Id',
      targetDAOKey: 'noteDAO'
    }
  ],
  methods: [ function toSummary() { return this.title + '!'; } ],
  actions: [
    {
      name: 'close',
      label: 'Close it',
      section: 'last',
      code: function() {},
      swiftCode: 'data.count = 0',
      isAvailable: function(count) { return count > 0; }
    },
    { name: 'onlyOnTheWeb', code: function() {} },
    {
      name: 'never',
      code: function() {},
      swiftCode: 'data.count = 1',
      isAvailable: function() { return false; }
    }
  ]
});
foam.CLASS({
  package: 'test.swift',
  name: 'LongForm',
  extends: 'test.swift.Form',
  properties: [ { class: 'Int', name: 'pages' } ]
});
const toNotes = {
  sourceModel: 'test.swift.Note',
  targetModel: 'test.swift.Note',
  inverseName: 'default',
  oneWay: true,
  targetDAOKey: 'noteDAO'
};
foam.RELATIONSHIP({
  ...toNotes,
  forwardName: 'answers',
  sourceProperty: { label: 'Replies to it' }
});
foam.RELATIONSHIP({
  ...toNotes,
  forwardName: 'unseen',
  sourceProperty: { hidden: true }
});
foam.RELATIONSHIP({
  ...toNotes,
  forwardName: 'unread',
  sourceProperty: { visibility: 'HIDDEN' }
});
foam.RELATIONSHIP({
  ...toNotes,
  forwardName: 'sometimes',
  sourceProperty: {
    visibility: function(open) {
      return open ? foam.u2.DisplayMode.RO : foam.u2.DisplayMode.HIDDEN;
    }
  }
});
foam.RELATIONSHIP({
  ...toNotes,
  forwardName: 'private',
  sourceProperty: { readPermissionRequired: true }
});
foam.RELATIONSHIP({
  ...toNotes,
  forwardName: 'elsewhere',
  targetDAOKey: 'otherNoteDAO'
});
foam.RELATIONSHIP({
  sourceModel: 'test.swift.Note',
  targetModel: 'test.swift.Form',
  forwardName: 'forms',
  inverseName: 'notes',
  cardinality: '*:*',
  targetDAOKey: 'formDAO'
});
foam.RELATIONSHIP({
  ...toNotes,
  forwardName: 'signed',
  inverseName: 'signedFor'
});
foam.RELATIONSHIP({
  ...toNotes,
  forwardName: 'shown',
  inverseName: 'shownFor'
});
foam.CLASS({
  package: 'test.swift',
  name: 'NoteDoorJunction',
  ids: [ 'sourceId', 'targetId' ],
  properties: [
    {
      class: 'Reference',
      of: 'test.swift.Note',
      name: 'sourceId'
    },
    {
      class: 'Reference',
      of: 'test.swift.Door',
      name: 'targetId'
    },
    {
      class: 'String',
      name: 'reason',
      required: true
    },
    { class: 'Int', name: 'height', min: 1 }
  ]
});
foam.RELATIONSHIP({
  sourceModel: 'test.swift.Note',
  targetModel: 'test.swift.Door',
  forwardName: 'doors',
  inverseName: 'notes',
  cardinality: '*:*',
  targetDAOKey: 'doorDAO'
});
foam.RELATIONSHIP({
  sourceModel: 'test.swift.Form',
  targetModel: 'test.swift.Door',
  forwardName: 'doors',
  inverseName: 'forms',
  cardinality: '*:*',
  targetDAOKey: 'doorDAO',
  ids: [ 'sourceId' ]
});
foam.ENUM({
  package: 'test.swift',
  name: 'Weather',
  values: [ { name: 'DRY' }, { name: 'WET' } ]
});
foam.CLASS({
  package: 'test.swift',
  name: 'Door',
  sections: [
    {
      name: 'open',
      title: 'Open',
      isAvailable: function(isOpen) { return isOpen; }
    },
    {
      name: 'right',
      permissionRequired: true
    },
    { name: 'later', isAvailable: async function(isOpen) { return true; } }
  ],
  properties: [
    {
      class: 'String',
      name: 'id'
    },
    {
      class: 'Boolean',
      name: 'isOpen'
    },
    {
      class: 'String',
      name: 'width',
      section: 'open'
    },
    {
      class: 'String',
      name: 'key',
      section: 'right'
    },
    { class: 'String', name: 'wind', section: 'later' },
    {
      class: 'String',
      name: 'sign',
      transient: true,
      expression: function(isOpen) { return isOpen ? 'Open' : 'Shut'; }
    },
    {
      class: 'String',
      name: 'echo',
      transient: true,
      expression: function(x) { return x; }
    },
    {
      class: 'String',
      name: 'nick',
      expression: function(sign) { return sign; }
    },
    {
      class: 'Enum',
      of: 'test.swift.Weather',
      name: 'weather',
      transient: true,
      visibility: 'RW',
      getter: function() { return test.swift.Weather.WET; }
    },
    {
      class: 'String',
      name: 'lock',
      writePermissionRequired: true,
      visibility: function(isOpen) { return foam.u2.DisplayMode.RW; }
    }
  ],
  methods: [ function toSummary() { return this.owner$find.name; } ],
  actions: [
    {
      name: 'shut',
      code: function() {},
      swiftCode: 'data.isOpen = false',
      isEnabled: function(isOpen) { return isOpen; }
    },
    {
      name: 'paint',
      code: function() {},
      swiftCode: 'data.width = ""',
      availablePermissions: [ 'door.paint' ]
    },
    {
      name: 'burn',
      code: function() {},
      swiftCode: 'data.width = ""',
      confirmationRequired: function() { return true; }
    },
    {
      name: 'sell',
      code: function() {},
      swiftCode: 'data.width = ""',
      confirmationRequired: function(isOpen) { return isOpen; }
    },
    {
      name: 'move',
      code: function() {},
      swiftCode: 'data.width = ""',
      confirmationView: function() { return null; }
    },
    {
      name: 'lend',
      code: function() {},
      swiftCode: 'data.width = ""',
      confirmationRequired: function(echo) { return echo; }
    }
  ]
});
foam.CLASS({
  package: 'test.swift',
  name: 'Reply',
  extends: 'test.swift.Note',
  properties: [ { class: 'StringArray', name: 'to' } ]
});
foam.INTERFACE({
  package: 'test.swift',
  name: 'NoteService',
  methods: [
    { name: 'close', type: 'test.swift.Note[]', args: 'Context x, Long[] ids' },
    { name: 'ping', args: 'Context x' }
  ]
});

const app = {
  models: [
    'test.swift.Note',
    'test.swift.Reply',
    'test.swift.Form',
    'test.swift.LongForm',
    'test.swift.Door',
    'test.swift.NoteFormJunction',
    'test.swift.NoteDoorJunction',
    'test.swift.FormDoorJunction',
    'foam.dao.ArraySink'
  ], daos: [
    {
      name: 'doorDAO',
      of: 'test.swift.Door'
    },
    {
      name: 'noteDoorJunctionDAO',
      of: 'test.swift.NoteDoorJunction'
    },
    {
      name: 'formDoorJunctionDAO',
      of: 'test.swift.FormDoorJunction'
    },
    {
      name: 'noteDAO',
      of: 'test.swift.Note'
    },
    {
      name: 'formDAO',
      of: 'test.swift.Form'
    },
    { name: 'noteFormJunctionDAO', of: 'test.swift.NoteFormJunction' } ],
  services: [ {
    name: 'noteService',
    of: 'test.swift.NoteService',
    reads: [ 'ping' ]
  } ], themes: [], colors: []
};
const warnings = [],
      files = generate(foam, root, app, warning => warnings.push(warning)),
      note = files.get('Note.swift'),
      form = files.get('Form.swift'),
      door = files.get('Door.swift');
const property = name =>
  form.split('\n').find(line => line.includes(`= Property("${name}"`));

test('a comment is the first sentence of the documentation, and "e.g." does not end a sentence', () => {
  assert.match(note, /^\/\/\/ A note on a row\.$/m);
  assert.match(
    note,
    /^ {2}\/\/\/ What a groom writes, e\.g\. "Oats, i\.e\. feed"\.$/m
  );
});

test('a property has the Swift type and value of its FOAM class', () => {
  assert.match(
    note,
    /static let TEXT: Property<String> = Property\("text", shortName: "t", of: classInfo, value: "a \\"b\\"", label: "Text"\)/
  );
  assert.match(
    note,
    /static let MOOD: Property<Mood> = Property\("mood", of: classInfo, value: \.CROSS, label: "Mood"\)/
  );
  assert.match(note, /static let PLACES: Property<\[Place\]>/);
  assert.match(files.get('Reply.swift'), /static let TO: Property<\[String\]>/);
});

test('a reference has the type of its target\'s id, and a Swift word is quoted', () => {
  assert.match(note, /public var `default`: Int \{/);
});

test('a property of one side only is left out', () =>
  assert.doesNotMatch(note, /OPEN/));

test('a method with a Swift body is written with the model\'s arguments; one without is not', () => {
  assert.match(
    note,
    /public func isAt\(_ `where`: String, _ n: Int\) -> Bool \{\n {4}text == `where` && n > 0\n {2}\}/
  );
  assert.doesNotMatch(note, /onlyInJS/);
});

test('the enums and nested records of a model come along, and a class knows its subclasses', () => {
  assert.deepEqual([ ...files.keys() ].sort(), [
    'ArraySink.swift', 'ColorToken.swift', 'Context.swift', 'Door.swift',
    'Form.swift', 'FormDoorJunction.swift', 'LongForm.swift',
    'ModelFunctions.swift', 'Mood.swift', 'Note.swift',
    'NoteDoorJunction.swift', 'NoteFormJunction.swift', 'NoteService.swift',
    'Place.swift', 'Reply.swift', 'Weather.swift'
  ]);
  assert.match(
    note,
    /instances: \["test\.swift\.Note", "test\.swift\.Reply"\]/
  );
});

test('a property has how it is shown, and leaves out what is the usual', () => {
  assert.match(
    property('title'),
    /label: "Name", help: "Say \\"it\\"", isRequired: true, limits: Limits\(min: 2, max: 80\)\)$/
  );
  assert.match(
    property('body'),
    /label: "Body", view: \.textArea\(rows: 3\)\)$/
  );
  assert.match(property('day'), /view: \.day\)$/);
  assert.match(
    property('count'),
    /visibility: Visibility\(create: \.HIDDEN, update: \.RO\), limits: Limits\(min: 1\)\)$/
  );
  assert.match(note, /"default".*view: \.reference\(daoKey: "noteDAO"\)/);
});

test('a reference has the label of what it points at, unless the model has another label', () => {
  assert.match(property('noteId'), /label: "Note", /);
  assert.match(property('otherId'), /label: "Other Id", /);
});

test('`visibility` wins, and what needs a permission or a function to show is never shown by mistake', () => {
  assert.match(property('locked'), /visibility: Visibility\(\.RO\)\)$/);
  assert.match(property('secret'), /visibility: Visibility\(\.HIDDEN\)\)$/);
  assert.match(
    property('guarded'),
    /visibility: Visibility\(create: \.HIDDEN, update: \.RO\)\)$/
  );
  assert.match(property('inner'), /visibility: Visibility\(\.HIDDEN\)\)$/);
  assert.match(
    property('later'),
    /visibility: Visibility\(create: \.HIDDEN, update: \.RO\)\)$/
  );
  assert.equal(
    warnings.filter(warning =>
      warning.startsWith('test.swift.Form.later.visibility')).length,
    1,
    'one function for three modes'
  );
});

test('a visibility function is a model function, and the careful mode is beside it', () => {
  assert.match(
    property('byFunction'),
    /visibility: Visibility\(update: \.RO, functions: \[\.EDIT: ModelFunction\("test\.swift\.Form\.byFunction\.updateVisibility", in: \.model, reads: \[COUNT\]\)\]\)\)$/
  );
  assert.match(
    property('byAll'),
    /visibility: Visibility\(ModelFunction\(".*visibility", in: \.model, reads: \[COUNT\]\)\), checks: \[ModelFunction\(".*validateObj", in: \.model, reads: \[BY_ALL\]\)\]\)$/
  );
  assert.match(
    files.get('ModelFunctions.swift'),
    /extension ModelFunctions \{\n {2}static let model = ModelFunctions\(#"""\n[\s\S]*defineFunction\("test\.swift\.Form\.byAll\.visibility"[\s\S]*\n"""#\)\n\}/
  );
});

test('sections are in their order, and what is in none comes last', () => {
  assert.deepEqual(form.match(/SectionAxiom\(.*/g), [
    'SectionAxiom(title: "First", properties: [DAY, BODY]),',
    'SectionAxiom(title: "Last", properties: [TITLE], actions: [',
    'SectionAxiom(properties: [COUNT, LOCKED, BY_FUNCTION, BY_ALL, LATER, SECRET, GUARDED, NOTE_ID, OTHER_ID, ID_])'
  ]);
  assert.match(form, /plural: "Forms to fill"/);
});

test('a body that foam3 has for its old Swift support is not written', () => {
  assert.match(files.get('ArraySink.swift'), /struct ArraySink: FObject/);
  assert.doesNotMatch(files.get('ArraySink.swift'), /func /);
});

test('an action with a Swift body is written, one without or one that is never there is not', () => {
  assert.match(
    form,
    /Action\("close", label: "Close it", isAvailable: ModelFunction\("test\.swift\.Form\.close\.isAvailable", in: \.model, reads: \[COUNT\]\)\) \{ data, x in data\.count = 0 \}/
  );
  assert.doesNotMatch(form, /onlyOnTheWeb|never/);
  assert.ok(
    warnings.includes(
      'test.swift.Form.onlyOnTheWeb: not generated, because it has no swiftCode'
    )
  );
});

test('what needs a permission is not offered, also when a function answers yes', () => {
  assert.match(
    door,
    /LOCK: .*visibility: Visibility\(create: \.HIDDEN, update: \.RO, functions: \[\.VIEW: ModelFunction\("[^"]*", in: \.model, reads: \[IS_OPEN\]\)\]\)\)$/m
  );
  assert.doesNotMatch(door, /Action\("paint"/);
  [ 'paint', 'right', 'later' ].forEach(name =>
    assert.ok(
      warnings.some(warning => warning.startsWith(`test.swift.Door.${name}`)),
      name
    ));
});

test('an action needs a confirmation when its model requires one, and always when the phone cannot run the function', () => {
  assert.match(
    door,
    /Action\("sell", label: "Sell", confirmation: \.when\(ModelFunction\("test\.swift\.Door\.sell\.confirmationRequired", in: \.model, reads: \[IS_OPEN\]\)\)\)/
  );
  [ 'burn', 'move', 'lend' ].forEach(name =>
    assert.match(
      door,
      new RegExp(
        `Action\\("${name}", label: "\\w+", confirmation: \\.always\\)`
      )
    ));
  assert.match(door, /Action\("shut".*\]\)\) \{/);
});

test('an abstract class is marked, and so is a property that validates its nested records', () => {
  assert.match(
    files.get('Place.swift'),
    /ClassInfo\(id: "test\.swift\.Place", label: "Place", isAbstract: true, instances/
  );
  assert.match(note, /PLACES: .*, autoValidate: true\)$/m);
  assert.doesNotMatch(note, /isAbstract|MOOD: .*autoValidate/);
});

test('a property that is worked out names its function, and one that does not travel cannot be typed', () => {
  assert.match(
    door,
    /SIGN: Property<String> = Property\("sign", of: classInfo, value: "", expression: ModelFunction\("test\.swift\.Door\.sign\.expression", in: \.model, reads: \[IS_OPEN\]\), label: "Sign", visibility: Visibility\(create: \.HIDDEN, update: \.RO\)\)$/m
  );
  assert.match(door, /var sign: String \{ get \{ self\[Self\.SIGN\] \} \}/);
  assert.match(door, /NICK: .*reads: \[SIGN\]\), label: "Nick"\)$/m);
  assert.match(door, /var nick: String \{ get \{ self\[Self\.NICK\] \} set/);
  assert.match(
    door,
    /WEATHER: Property<Weather> = .*Door\.weather\.getter", in: \.model, reads: \[\]\).*Visibility\(create: \.HIDDEN, read: \.RW, update: \.RO\)\)$/m
  );
  assert.ok(files.has('Weather.swift'));
  assert.doesNotMatch(door, /ECHO/);
  assert.match(door, /searchColumns: \[any PropertyInfo\] = \[[^\]]*NICK/);
  assert.doesNotMatch(
    door.slice(door.indexOf('let searchColumns')).split('\n')[0],
    /SIGN/
  );
});

test('a section and a button have their functions, and a section whose function cannot run is left out', () => {
  assert.match(
    door,
    /SectionAxiom\(title: "Open", properties: \[WIDTH\], isAvailable: ModelFunction\("test\.swift\.Door\.open\.isAvailable", in: \.model, reads: \[IS_OPEN\]\)\)/
  );
  assert.match(
    door,
    /Action\("shut", label: "Shut", isEnabled: ModelFunction\("test\.swift\.Door\.shut\.isEnabled", in: \.model, reads: \[IS_OPEN\]\)\)/
  );
  assert.doesNotMatch(
    door.slice(door.indexOf('let sections'), door.indexOf('let tableColumns')),
    /WIND|KEY/
  );
});

test('columns are the model\'s, and a search looks in the texts among them', () => {
  assert.match(form, /tableColumns: \[any PropertyInfo\] = \[TITLE, DAY\]/);
  assert.match(form, /searchColumns: \[any PropertyInfo\] = \[TITLE\]/);
});

test('a name is the model\'s own: one text as Swift, any other as a model function, and the build warns about one that the phone cannot run', () => {
  assert.match(note, /func toSummary\(\) -> String \{ text \}/);
  assert.match(
    files.get('Reply.swift'),
    /func toSummary\(\) -> String \{ text \}/
  );
  assert.match(
    form,
    /static let summaryFunction = ModelFunction\("test\.swift\.Form\.toSummary", in: \.model, reads: \[TITLE\]\)\n  public func toSummary\(\) -> String \{ summary\(from: Self\.summaryFunction\) \}/
  );
  assert.match(
    files.get('LongForm.swift'),
    /ModelFunction\("test\.swift\.LongForm\.toSummary"/
  );
  assert.doesNotMatch(door + files.get('Place.swift'), /toSummary/);
  assert.ok(
    warnings.some(warning => warning.startsWith('test.swift.Door.toSummary'))
  );
});

test('a relationship names what links its rows to a row: their reference, or the two ids of a junction', () => {
  assert.ok(
    note.includes(
      'Relationship("answers", label: "Replies to it", daoKey: "noteDAO", targetProperty: Note.DEFAULT)'
    )
  );
  const junction =
'junctionDAOKey: "noteFormJunctionDAO", junction: NoteFormJunction.self';
  assert.ok(
    note.includes(
      `Relationship("forms", label: "Forms", daoKey: "formDAO", of: Form.self, ${junction}, sourceProperty: NoteFormJunction.SOURCE_ID, targetProperty: NoteFormJunction.TARGET_ID)`
    )
  );
  assert.ok(
    form.includes(
      `Relationship("notes", label: "Notes", daoKey: "noteDAO", of: Note.self, ${junction}, sourceProperty: NoteFormJunction.TARGET_ID, targetProperty: NoteFormJunction.SOURCE_ID)`
    )
  );
});

test('a relationship has no New button where the link of a new row could not be saved, and the build says why', () => {
  const canCreate = (swift, name) =>
    ! swift
      .split('\n')
      .find(line => line.includes(`Relationship("${name}"`))
      .includes('canCreate: false');
  assert.deepEqual(
    [ [ note, 'answers' ], [ note, 'forms' ], [ form, 'notes' ] ].map(
      a => canCreate(...a)
    ),
    [ true, true, true ]
  );
  assert.deepEqual(
    [
      [ note, 'signed' ],
      [ note, 'shown' ],
      [ note, 'doors' ],
      [ door, 'notes' ],
      [ form, 'doors' ]
    ].map(
      a => canCreate(...a)
    ),
    [ false, false, false, false, false ]
  );
  [
    'Note.signed.New: not generated, because a person needs a permission to write `signedFor`', 'Note.shown.New: not generated, because `shownFor` does not travel',
    'Note.doors.New: not generated, because NoteDoorJunction also needs `reason` and `height`', 'Form.doors.New: not generated, because the id of FormDoorJunction is not its two ids'
  ].forEach(warning =>
    assert.ok(warnings.includes('test.swift.' + warning), warning));
});

test('a relationship that nobody may see, or into a DAO that the app does not have, is not written', () => {
  assert.doesNotMatch(note, /unseen|unread|sometimes|private|elsewhere/);
  [
    /Note\.private: not generated, because it needs a permission/,
    /Note\.sometimes: .* a function decides when it shows/,
    /Note\.elsewhere: .* the app's config file lists no otherNoteDAO/
  ].forEach(
    warning => assert.match(warnings.join('\n'), warning)
  );
  assert.doesNotMatch(files.get('Place.swift'), /relationships/);
});

test('a context knows the class of each DAO', () =>
  assert.match(files.get('Context.swift'), /"noteDAO": Note\.self,/));

test('a context gives any DAO of the class, so an app can put its own there', () =>
  assert.match(
    files.get('Context.swift'),
    /public var noteDAO: any DAO<Note> \{ dao\("noteDAO"\) \}/
  ));

test('an enum keeps its ordinals, labels and own properties', () => {
  assert.match(files.get('Mood.swift'), /case CROSS = 1/);
  assert.match(files.get('Mood.swift'), /case \.CROSS: "Cross \\"x\\""/);
  assert.match(files.get('Mood.swift'), /var sign: String/);
});

test('a service leaves the context to the server and marks the calls that only read', () => {
  const service = files.get('NoteService.swift');
  assert.match(
    service,
    /func close\(ids: \[Int\]\) async throws -> \[Note\] \{\n {4}try await call\("close", \[ids\.json\], isRead: false\) \?\? \[\]/
  );
  assert.match(
    service,
    /func ping\(\) async throws \{\n {4}let _: JSON\? = try await call\("ping", \[\], isRead: true\)/
  );
});

/** A new folder, with a journals/services.jrl when one is given. */
function folderWith(services) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'swift-'));
  if ( services ) {
    fs.mkdirSync(path.join(folder, 'journals'));
    fs.writeFileSync(path.join(folder, 'journals/services.jrl'), services);
  }
  return folder;
}

test('a DAO\'s class comes from its CSpec, and a DAO with none is an error', () => {
  const app = folderWith(
    'p({\n  "class": "foam.core.boot.CSpec",\n  "name": "gateDAO",\n  "client": "{\\"of\\":\\"x\\"}"\n})\np({\n  "class": "foam.core.boot.CSpec",\n  "name": "barnDAO",\n  "client": {"of": "test.swift.Note"}\n})\n'
  );
  assert.equal(daoClass(app, 'barnDAO'), 'test.swift.Note');
  assert.throws(
    () => daoClass(app, 'noSuchDAO'),
    /No CSpec named noSuchDAO gives a class .*name: 'noSuchDAO', of:/
  );
  assert.throws(
    () => daoClass(folderWith(), 'gateDAO'),
    /No CSpec named gateDAO/,
    'an app need not have the folder journals'
  );
});

test('the steps of space keep foam3\'s names, in points', () => {
  const swift = writeSpaces(spaces(foam, { themes: [ 'foam.u2.CSSTokens' ] }));
  assert.match(swift, /static let space1: CGFloat = 4\n/);
  assert.match(swift, /static let space0_5: CGFloat = 2\n/);
});

test('types and colors are read', () => {
  assert.equal(swiftTypeOf('a.b.Gate[]'), '[Gate]');
  assert.deepEqual(parseColor('#fff'), [ 255, 255, 255, 255 ]);
  assert.deepEqual(parseColor('rgba(74,85,192,0.14)'), [ 74, 85, 192, 36 ]);
  assert.equal(parseColor('var(--x)'), null);
});

test('a changed, a missing and a left-over file are out of date', () => {
  const folder = folderWith();
  const head = files.get('Note.swift').split('\n')[0];
  [ 'Barn.swift', 'Gate.swift' ].forEach(name =>
    fs.writeFileSync(path.join(folder, name), head + 'as it is'));
  const { old, gone } = stale(
    folder,
    new Map([ [ 'Barn.swift', 'other' ], [ 'New.swift', '' ] ])
  );
  assert.deepEqual(old, [ 'Barn.swift', 'New.swift' ]);
  assert.deepEqual(gone, [ 'Gate.swift' ]);
});

test('a file that a person wrote is not removed, and not written over', () => {
  const folder = folderWith(), own = path.join(folder, 'BarnsApp.swift');
  fs.writeFileSync(own, 'import SwiftUI');
  const files = new Map([ [ 'Barn.swift', 'new' ] ]),
        { old, gone } = stale(folder, files);
  update(folder, files, old, gone);
  assert.deepEqual(
    fs.readdirSync(folder).filter(name => name.endsWith('.swift')).sort(),
    [ 'Barn.swift', 'BarnsApp.swift' ]
  );
  assert.throws(
    () => stale(folder, new Map([ [ 'BarnsApp.swift', 'new' ] ])),
    /BarnsApp\.swift is not a generated file/
  );
});

/** The files of these models alone, and what the build says about them. */
function build(...models) {
  const said = [],
        files = generate(
          foam,
          root,
          { models, daos: [], services: [], themes: [], colors: [] },
          warning => said.push(warning)
        );
  return { files, said };
}

test('the build names each view that the phone does not know, in one line for each class', () => {
  foam.CLASS({
    package: 'test.swift',
    name: 'Fence',
    properties: [
      { class: 'String', name: 'id' },
      {
        class: 'String',
        name: 'wood',
        view: { class: 'foam.u2.view.ChoiceView', choices: [ 'Oak', 'Pine' ] }
      },
      { class: 'Int', name: 'posts', view: 'foam.u2.RangeView' },
      { class: 'String', name: 'made', view: function() { return null; } },
      { class: 'Boolean', name: 'isHigh', view: 'foam.u2.view.TextField' },
      { class: 'String', name: 'text', view: 'foam.u2.tag.TextArea' },
      {
        class: 'String',
        name: 'line',
        view: { class: 'foam.u2.TextField', placeholder: 'Oak' }
      },
      { class: 'Boolean', name: 'isOld', view: 'foam.u2.Switch' },
      { class: 'Int', name: 'usual', view: 'foam.u2.view.IntView' },
      { class: 'Date', name: 'day' },
      { class: 'String', name: 'never', view: 'x.Odd', hidden: true },
      { class: 'String', name: 'away', view: 'x.Odd', visibility: 'HIDDEN' }
    ]
  });
  const { files, said } = build('test.swift.Fence');
  assert.deepEqual(said, [
    'test.swift.Fence: the phone does not know the view of `wood` (foam.u2.view.ChoiceView), `posts` (foam.u2.RangeView), `made` (a function), `isHigh` (foam.u2.view.TextField). It uses the field for the type of the property.'
  ]);
  assert.match(files.get('Fence.swift'), /"text".*view: \.textArea\(rows: 4\)/);
});

test('the build says what the phone does with a property that needs a permission to read, in one line for each class', () => {
  foam.CLASS({
    package: 'test.swift',
    name: 'Animal',
    properties: [
      { class: 'String', name: 'id' },
      { class: 'String', name: 'vetNotes', readPermissionRequired: true },
      {
        class: 'String',
        name: 'owner',
        view: 'x.Odd',
        readPermissionRequired: true
      },
      {
        class: 'String',
        name: 'never',
        readPermissionRequired: true,
        hidden: true
      }
    ]
  });
  assert.deepEqual(build('test.swift.Animal').said, [
    'test.swift.Animal: a person needs a permission to read `vetNotes`, `owner`. The phone does not ask for that permission. It hides the property on the page and in the form for everybody. A list has it as a column when the model does, and shows the value there when the server sends it.'
  ]);
});

test('an amount of money knows the property with its unit, and the build warns when it does not', () => {
  foam.CLASS({
    package: 'test.swift',
    name: 'Bill',
    properties: [
      { class: 'String', name: 'id' },
      { class: 'String', name: 'currency' },
      {
        class: 'UnitValue',
        name: 'price',
        unitPropName: 'currency',
        view: 'foam.u2.view.CurrencyInputView',
        required: true
      },
      { class: 'UnitValue', name: 'tax' },
      { class: 'UnitValue', name: 'tip', unitPropName: 'noSuch' }
    ]
  });
  const { files, said } = build('test.swift.Bill'),
        bill = files.get('Bill.swift');
  assert.match(
    bill,
    /PRICE: Property<Int> = .*view: \.unitValue\(unitPropName: "currency"\), isRequired: true\)/
  );
  assert.match(
    bill,
    /TAX: Property<Int> = Property\("tax", of: classInfo, value: 0, label: "Tax"\)/
  );
  assert.deepEqual(said, [
    'test.swift.Bill: the phone does not know the unit of `tax`, `tip`: `unitPropName` names no property that the phone has. It shows the number as it is stored, such as 1200 for $12.00.'
  ]);
});

test('a property for an object of any class stays JSON', () => {
  foam.CLASS({
    package: 'test.swift',
    name: 'Holder',
    properties: [
      { class: 'String', name: 'id' },
      { class: 'FObjectProperty', name: 'any' },
      {
        class: 'foam.mlang.predicate.PredicateProperty',
        name: 'predicate'
      }
    ]
  });
  const { files } = build('test.swift.Holder'),
        holder = files.get('Holder.swift');
  assert.match(
    holder,
    /ANY: Property<JSON> = Property\("any", of: classInfo, value: \.null/
  );
  assert.match(holder, /PREDICATE: Property<JSON> = /);
  assert.ok(! files.has('FObject.swift') && ! files.has('Predicate.swift'));
});

test('the models of a Swift package are not public, and it has no file of an app', () => {
  const files = generate(
    foam,
    root,
    { access: 'internal', models: [ 'test.swift.Note' ] },
    () => {}
  );
  assert.deepEqual([ ...files.keys() ].sort(), [
    'ModelFunctions.swift',
    'Mood.swift',
    'Note.swift',
    'Place.swift'
  ]);
  for ( const [ name, text ] of files ) {
    assert.doesNotMatch(text, /^\s*public /m, name);
  }
});

test('a DAO whose rows have no property id is refused, and a junction is not', () => {
  foam.CLASS({
    package: 'test.swift',
    name: 'Town',
    ids: [ 'code' ],
    properties: [ { class: 'String', name: 'code' } ]
  });
  const app = of => ({
    models: [ of ],
    daos: [ { name: 'rowDAO', of } ],
    services: [],
    themes: [],
    colors: []
  });
  assert.throws(
    () => generate(foam, root, app('test.swift.Town'), () => {}),
    /rowDAO: the id of test\.swift\.Town is `code`/
  );
  assert.ok(
    generate(foam, root, app('test.swift.NoteDoorJunction'), () => {}).has(
      'NoteDoorJunction.swift'
    )
  );
});

test('a name that is a word of Swift is marked', () => {
  foam.ENUM({
    package: 'test.swift',
    name: 'Pause',
    values: [ { name: 'default' } ]
  });
  foam.CLASS({
    package: 'test.swift',
    name: 'Shift',
    properties: [
      { class: 'Int', name: 'break' },
      { class: 'Enum', of: 'test.swift.Pause', name: 'pause' }
    ]
  });
  const swift = generate(
    foam,
    root,
    {
      models: [ 'test.swift.Shift' ],
      daos: [],
      services: [],
      themes: [],
      colors: []
    },
    () => {}
  );
  assert.match(swift.get('Shift.swift'), /public var `break`: Int/);
  assert.match(swift.get('Pause.swift'), /case `default` = 0/);
});

test('a new row starts with the `value` of each property, and the build warns when it cannot', () => {
  foam.CLASS({
    package: 'test.values',
    name: 'Barn',
    properties: [ { class: 'String', name: 'id' } ]
  });
  foam.CLASS({
    package: 'test.values',
    name: 'Stall',
    properties: [
      { class: 'String', name: 'id' },
      {
        class: 'Reference',
        of: 'test.values.Barn',
        name: 'barn',
        value: 'main'
      },
      { class: 'StringArray', name: 'tags', value: [ 'a', 'b' ] },
      { class: 'Array', name: 'list', value: [ 1, true ] },
      { class: 'FloatArray', name: 'sizes', value: [ 1.5 ] },
      { name: 'free', value: 'hay' },
      { name: 'count', value: 7 },
      { name: 'map', value: { a: [ null, 1.5 ] } },
      { name: 'none', value: {} },
      { class: 'Date', name: 'built', value: '2026-01-02' },
      { class: 'DateTime', name: 'seen', value: 5 },
      { name: 'pattern', value: /a/ }
    ]
  });
  const warned = [],
        stall = generate(
          foam,
          root,
          {
            models: [ 'test.values.Barn', 'test.values.Stall' ],
            daos: [], services: [], themes: [], colors: []
          },
          warning => warned.push(warning)
        ).get('Stall.swift');
  const value = name =>
    new RegExp(`= Property\\("${name}", of: classInfo, value: (.*), label: `)
      .exec(stall)[1];
  assert.deepEqual(
    [ 'barn', 'tags', 'list', 'sizes', 'free', 'count', 'map', 'none' ]
      .map(value),
    [
      '"main"', '["a", "b"]', '[.int(1), .bool(true)]', '[1.5]',
      '.string("hay")', '.int(7)',
      '.object(["a": .array([.null, .double(1.5)])])', '.object([:])'
    ]
  );
  assert.deepEqual(
    [ 'built', 'seen', 'pattern' ].map(value),
    [ 'nil', 'nil', '.null' ]
  );
  assert.deepEqual(
    warned.map(warning => warning.split(':')[0]),
    [
      'test.values.Stall.built.value',
      'test.values.Stall.seen.value',
      'test.values.Stall.pattern.value'
    ]
  );
});

test('a relationship is left out when the app does not take its reference', () => {
  foam.CLASS({
    package: 'test.only',
    name: 'Barn',
    properties: [ { class: 'String', name: 'id' } ]
  });
  foam.CLASS({
    package: 'test.only',
    name: 'Gate',
    properties: [ { class: 'String', name: 'id' } ]
  });
  foam.CLASS({
    package: 'test.only',
    name: 'Door',
    properties: [ { class: 'String', name: 'id' } ]
  });
  const barn = {
    sourceModel: 'test.only.Barn',
    oneWay: true
  };
  foam.RELATIONSHIP({
    ...barn,
    targetModel: 'test.only.Gate',
    forwardName: 'gates',
    inverseName: 'barn',
    targetDAOKey: 'gateDAO'
  });
  foam.RELATIONSHIP({
    ...barn,
    targetModel: 'test.only.Door',
    forwardName: 'doors',
    inverseName: 'barns',
    cardinality: '*:*',
    targetDAOKey: 'doorDAO'
  });
  const warned = [],
        files = generate(
          foam,
          root,
          {
            models: [
              'test.only.Barn',
              'test.only.Door',
              { id: 'test.only.Gate', only: [ 'id' ] },
              { id: 'test.only.BarnDoorJunction', only: [ 'sourceId' ] }
            ],
            daos: [
              { name: 'gateDAO', of: 'test.only.Gate' },
              { name: 'doorDAO', of: 'test.only.Door' },
              { name: 'barnDoorJunctionDAO', of: 'test.only.BarnDoorJunction' }
            ],
            services: [], themes: [], colors: []
          },
          warning => warned.push(warning)
        );
  assert.doesNotMatch(files.get('Barn.swift'), /Relationship\(/);
  assert.match(warned.join('\n'), /Barn\.gates: .*`barn` of Gate/);
  assert.match(
    warned.join('\n'),
    /Barn\.doors: .*`targetId` of BarnDoorJunction/
  );
});

test('a class that is renamed only by its capitals keeps its file', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'swift-')),
        text = files.get('Note.swift');
  fs.writeFileSync(path.join(folder, 'Dao.swift'), text);
  const renamed = new Map([ [ 'DAO.swift', text ] ]),
        { old, gone } = stale(folder, renamed);
  update(folder, renamed, old, gone);
  assert.deepEqual(fs.readdirSync(folder), [ 'DAO.swift' ]);
});

// Linux tells the capitals of a file name apart, a Mac does not
test('each -T in the texts is a tooling file, with the same capitals', () => {
  const tooling = fs.readdirSync(path.join(root, 'tools'));
  const texts = [
    'tools/SwiftMaker.js', 'tools/SwiftTooling.js', 'swift/demo/README.md',
    'swift/demo/barns.js', 'swift/FoamKit/Tests/models.js',
    '.github/workflows/swift.yml', 'doc/guides/SwiftFirstApp.md',
    'doc/guides/SwiftInside.md', 'doc/guides/SwiftModelWords.md'
  ];
  const wrong = texts.flatMap(file =>
    [ ...fs.readFileSync(path.join(root, file), 'utf8').matchAll(/ -T(\w+)/g) ]
      .filter(([ , name ]) => ! tooling.includes(name + 'Tooling.js'))
      .map(([ found ]) => `${file}:${found}`));
  assert.deepEqual(wrong, []);
});
