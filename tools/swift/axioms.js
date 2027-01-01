/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// What a model has besides its data, as Swift: how a property is shown, which
// values are right, and in which section it is.
const { named, constantOf, travels } = require('./names');
const { swiftName } = require('./refinements');
const text = JSON.stringify;

/**
 * A property gets the view of the first class in this list that it is an
 * instance of. The others get the view of their Swift type.
 */
const VIEWS = [
  [
    'foam.lang.Reference',
    p => p.targetDAOKey && `.reference(daoKey: "${p.targetDAOKey}")`
  ],
  [ 'foam.lang.Password',    () => '.password' ],
  [ 'foam.lang.EMail',       () => '.email' ],
  [ 'foam.lang.PhoneNumber', () => '.phone' ],
  [ 'foam.lang.URL',         () => '.url' ],
  [
    'foam.lang.UnitValue',
    ( p, functions ) => unitOf(p, functions) &&
      `.unitValue(unitPropName: ${text(p.unitPropName)})`
  ],
  [ 'foam.lang.DateTime',    () => null ],
  [ 'foam.lang.Date',        () => '.day' ],
  [
    'foam.lang.String',
    p =>
      p.view &&
      p.view.class === 'foam.u2.tag.TextArea' &&
      `.textArea(rows: ${p.view.rows || 4})`
  ]
];

/** The property that has the unit of an amount, such as its currency. */
const unitOf = (p, functions) =>
  functions.properties.find(q => q.name === p.unitPropName);

function viewOf(foam, p, functions) {
  const found = VIEWS.find(([ id ]) => {
    const cls = foam.lookup(id, true);
    return cls && cls.isInstance(p);
  });
  return found && found[1](p, functions) || null;
}

/** The class of a view, as a model can give it. */
function classOfView(view) {
  if ( typeof view === 'function' ) return 'a function';
  if ( typeof view === 'string' ) return view;
  const cls = view.class || view.cls_;
  return cls && cls.id || cls;
}

/**
 * Whether the field on the phone does the work of the property's `view`: the
 * maker reads that view, or it is the one that U2 has for the class of the
 * property.
 */
function hasViewOf(foam, p, functions) {
  const view = classOfView(p.view);
  if ( String(viewOf(foam, p, functions)).startsWith('.textArea') ) return true;
  if ( foam.lang.UnitValue.isInstance(p) &&
    view === 'foam.u2.view.CurrencyInputView' ) {
    return true;
  }
  // U2 has a check box for a Boolean, and the phone has a switch
  if ( foam.lang.Boolean.isInstance(p) && view === 'foam.u2.Switch' ) {
    return true;
  }
  const plain = p.clone();
  plain.clearProperty('view');
  const usual = classOfView(plain.view),
        cls = foam.lookup(usual, true),
        typed = cls && cls.getAxiomByName('writeView');
  return view === usual ||
    !! ( typed && typed.value ) && view === classOfView(typed.value);
}

/**
 * Warns of what the model says about a property and the phone does not do. An
 * app has many properties, so there is one line for each class.
 */
function warnOfProperties(foam, functions) {
  const shown = functions.properties.filter(p => ! p.hidden),
        names = properties => properties.map(p => `\`${p.name}\``).join(', ');
  const guarded = shown.filter(p => p.readPermissionRequired);
  if ( guarded.length ) {
    functions.say(
      `a person needs a permission to read ${names(guarded)}. The phone does not ask for that permission. It hides the property on the page and in the form for everybody. A list has it as a column when the model does, and shows the value there when the server sends it.`
    );
  }
  const isNeverShown = p => {
    const mode = functions.settle(p.visibility);
    return ( mode && mode.name || mode ) === 'HIDDEN';
  };
  const unknown = shown.filter(p =>
    p.hasOwnProperty('view') &&
    p.view &&
    ! guarded.includes(p) &&
    ! isNeverShown(p) &&
    ! hasViewOf(foam, p, functions));
  if ( unknown.length ) {
    functions.say(
      `the phone does not know the view of ${unknown.map(p => `${names([ p ])} (${classOfView(p.view)})`).join(', ')}. It uses the field for the type of the property.`
    );
  }
  const bare = shown.filter(p =>
    foam.lang.UnitValue.isInstance(p) && ! unitOf(p, functions));
  if ( bare.length ) {
    functions.say(
      `the phone does not know the unit of ${names(bare)}: \`unitPropName\` names no property that the phone has. It shows the number as it is stored, such as 1200 for $12.00.`
    );
  }
}

const MODES = [
  [ 'create', 'createVisibility', 'RW', 'HIDDEN', 'CREATE' ],
  [ 'read', 'readVisibility', 'RO', 'RO', 'VIEW' ],
  [ 'update', 'updateVisibility', 'RW', 'RO', 'EDIT' ]
];

/**
 * As in foam3, `visibility` wins over the other three. A function runs on the
 * phone (modelFunctions.js). When it cannot, its property is hidden in a new
 * row and read-only in an old one: `careful`. A property that needs a
 * permission to read is hidden. A property that needs a permission to write, or
 * that does not travel, is read-only.
 */
function visibilityOf(foam, p, functions) {
  if ( p.readPermissionRequired ) return 'Visibility(.HIDDEN)';
  const isFixed = p.writePermissionRequired || ! travels(p),
        locked = {
          create: isFixed,
          update: isFixed || p.updatePermissionRequired
        };
  // `visibility` stands for all three modes and is written once
  const write = foam.Function.memoize1(name =>
    functions.write(`${p.name}.${name}`, p[name]));
  const modes = MODES.map(
    ([ mode, property, usual, careful, controllerMode ]) => {
      const name = p.visibility ? 'visibility' : property,
            value = functions.settle(p[name]);
      if ( typeof value === 'function' ) {
        return {
          mode,
          usual,
          controllerMode,
          is: careful,
          written: ! locked[mode] && write(name)
        };
      }
      const is = value && value.name || value || usual;
      return {
        mode,
        usual,
        is: locked[mode] && is !== 'HIDDEN' ? careful : is
      };
    });
  const byFunction = modes.filter(m => m.written);
  if ( byFunction.length === modes.length && p.visibility ) {
    return `Visibility(${byFunction[0].written})`;
  }
  if ( ! byFunction.length && modes.every(m => m.is === modes[0].is) ) {
    return `Visibility(.${modes[0].is})`;
  }
  const parts = modes
    .filter(m => m.is !== m.usual)
    .map(m => `${m.mode}: .${m.is}`);
  if ( byFunction.length ) {
    parts.push(
      `functions: [${byFunction.map(m => `.${m.controllerMode}: ${m.written}`).join(', ')}]`
    );
  }
  return parts.length ? `Visibility(${parts.join(', ')})` : null;
}

function limitsOf(foam, p) {
  const [ min, max ] = foam.lang.String.isInstance(p) ?
    [ p.minLength, p.maxLength ] :
    [ p.min, p.max ];
  const limits = [ [ 'min', min ], [ 'max', max ] ].filter(([ , n ]) =>
    typeof n === 'number');
  return limits.length ?
    `Limits(${limits.map(([ name, n ]) => `${name}: ${n}`).join(', ')})` :
    null;
}

/**
 * A reference shows the name of its row, so "Barn Id" is "Barn" unless the
 * model gives a label of its own.
 */
function labelOf(foam, p) {
  return foam.lang.Reference.isInstance(p) && ! p.hasOwnProperty('label') ?
    p.label.replace(/ Id$/, '') :
    p.label;
}

/**
 * `, label: "Barn", visibility: Visibility(.HIDDEN)`: only what differs from
 * the runtime's own default.
 */
function shownAs(foam, p, functions) {
  const checks = p.hidden ? [] : functions.writeChecks(p);
  return [
    [ 'expression', functions.workOut(p) ],
    [ 'factory', functions.writeFactory(p) ],
    [ 'label', p.label && p.label !== p.name ? text(labelOf(foam, p)) : null ],
    [ 'help', p.help ? text(p.help) : null ],
    [ 'view', viewOf(foam, p, functions) ],
    [
      'visibility',
      p.hidden ? 'Visibility(.HIDDEN)' : visibilityOf(foam, p, functions)
    ],
    [ 'isRequired', p.required ? 'true' : null ],
    [ 'limits', limitsOf(foam, p) ],
    [ 'checks', checks.length ? `[${checks.join(', ')}]` : null ],
    [ 'autoValidate', p.autoValidate ? 'true' : null ]
  ]
    .filter(([ , value ]) => value)
    .map(([ name, value ]) => `, ${name}: ${value}`)
    .join('');
}

/**
 * `, isAvailable: ModelFunction(…)`; '' when it is always true, and null when
 * it is never true or the phone cannot run it.
 */
function writeCondition(functions, name, which, code) {
  const value = functions.settle(code);
  if ( typeof value !== 'function' ) {
    return value === null || value === undefined || value ? '' : null;
  }
  const written = functions.write(`${name}.${which}`, value);
  return written && `, ${which}: ${written}`;
}

/**
 * `, confirmation: .when(ModelFunction(…))`: whether the person must confirm
 * before the action runs. Always, when the phone cannot run the function.
 */
function writeConfirmation(functions, a) {
  const value = a.confirmationView ?
    true :
    functions.settle(a.confirmationRequired);
  if ( ! value ) return '';
  const written = typeof value === 'function' &&
    functions.write(`${a.name}.confirmationRequired`, value);
  return written ?
    `, confirmation: .when(${written})` :
    ', confirmation: .always';
}

/**
 * `Action("archive", label: "Archive") { data, x in … }`, and null for one that
 * the phone does not offer.
 */
function writeAction(a, functions) {
  if ( a.availablePermissions.length || a.enabledPermissions.length ) {
    return functions.leaveOut(a.name, 'it needs a permission');
  }
  const conditions = [ 'isAvailable', 'isEnabled' ].map(which =>
    writeCondition(functions, a.name, which, a[which]));
  return conditions.includes(null) ?
    null :
    `Action(${text(a.name)}, label: ${text(a.label || a.name)}${conditions.join('')}${writeConfirmation(functions, a)}) { data, x in ${a.swiftCode.trim()} }`;
}

/**
 * As foam3's AbstractSectionedDetailView: the model's sections in their order,
 * then what is in none, with no title. A section that needs a permission, or a
 * function that the phone cannot run, is left out with all that is in it.
 */
function writeSections(foam, cls, functions) {
  const shown = functions.properties.filter(p => ! p.hidden);
  // an id is only a long number to a person, so it comes last. The web shows it
  // first
  const byOrder = (a, b) =>
    ( a.name === 'id' ) - ( b.name === 'id' ) ||
    ( a.order || 0 ) - ( b.order || 0 );
  const actions = cls.getAxiomsByClass(foam.lang.Action).filter(a =>
    a.swiftCode || functions.leaveOut(a.name, 'it has no swiftCode'));
  const axioms = cls
    .getAxiomsByClass(foam.layout.SectionAxiom)
    .slice()
    .sort(byOrder);
  const taken = new Set();
  const section = (axiom, properties, ownActions) => {
    const written = ownActions
      .map(a => writeAction(a, functions))
      .filter(Boolean);
    if ( ! properties.length && ! written.length ) return null;
    const condition = axiom ?
      writeCondition(functions, axiom.name, 'isAvailable', axiom.isAvailable) :
      '';
    if ( condition === null ) return null;
    if ( axiom && axiom.permissionRequired ) {
      return functions.leaveOut(axiom.name, 'it needs a permission');
    }
    const title = axiom && typeof axiom.title === 'string' && axiom.title;
    const parts = [
      ...title ? [ `title: ${text(title)}` ] : [],
      `properties: [${properties.map(p => constantOf(foam, p)).join(', ')}]${condition}`,
      ...written.length ?
        [ `actions: [\n      ${written.join(',\n      ')}\n    ]` ] :
        []
    ];
    return `    SectionAxiom(${parts.join(', ')})`;
  };
  const take = keep => {
    const found = [ ...shown, ...actions ].filter(a =>
      ! taken.has(a) && keep(a));
    found.forEach(a => taken.add(a));
    return [
      found.filter(a => shown.includes(a)).sort(byOrder),
      found.filter(a => actions.includes(a))
    ];
  };
  const written = axioms.map(s => {
    const names = s.hasOwnProperty('properties') &&
      s.properties.map(p => p.name || p);
    return section(
      s,
      ...take(a =>
        names ?
          names.includes(a.name) ||
          a.section === s.name && actions.includes(a) :
          a.section === s.name)
    );
  });
  return [ ...written, section(null, ...take(() => true)) ].filter(Boolean);
}

/**
 * The rows of other DAOs that belong to a row (foam3's Relationship). `daos`
 * has the class of each DAO of the app: a relationship into another DAO has
 * nothing to show here. foam3's own `visibility` hides a relationship until the
 * row is saved, and the phone shows them only on the page of a saved row. If
 * the model's `visibility` is a function, the relationship is left out. Where
 * the link of a new row could not be saved, the relationship has `canCreate:
 * false`, so it has no New button.
 */
function writeRelationships(foam, cls, functions, daos) {
  const {
    OneToManyRelationshipAxiom: ToMany,
    ManyToManyRelationshipAxiom: OfPairs
  } = foam.dao;
  return cls
    .getAxiomsByClass(ToMany)
    .concat(cls.getAxiomsByClass(OfPairs))
    .map(a => {
      const p = cls.getAxiomByName(a.propertyName),
            of = daos.get(a.targetDAOKey),
            pairs = OfPairs.isInstance(a) && daos.get(a.junctionDAOKey);
      const modes = [ 'visibility', 'readVisibility' ]
        .filter(name => p.hasOwnProperty(name))
        .map(name => functions.settle(p[name]));
      if ( p.hidden ||
        ! functions.takes(p) ||
        modes.some(mode => ( mode && mode.name || mode ) === 'HIDDEN') ) {
        return null;
      }
      if ( p.readPermissionRequired ) {
        return functions.leaveOut(p.name, 'it needs a permission');
      }
      if ( modes.some(mode => typeof mode === 'function') ) {
        return functions.leaveOut(p.name, 'a function decides when it shows');
      }
      if ( ! of || pairs === undefined ) {
        return functions.leaveOut(
          p.name,
          `the app's config file lists no ${of ? a.junctionDAOKey : a.targetDAOKey}`
        );
      }
      const ends = pairs ?
        [ [ pairs, a.sourceProperty ], [ pairs, a.targetProperty ] ] :
        [ [ of, a.targetPropertyName ] ];
      // the Swift of a class has no constant for what the phone does not have
      const absent = ends.find(([ on, name ]) =>
        ! functions.propertiesOf(on).some(q => q.name === name));
      if ( absent ) {
        const [ on, name ] = absent;
        return functions.leaveOut(
          p.name,
          `the phone does not have the property \`${name}\` of ${on.name} (it is transient, or the app's \`only\` list leaves it out)`
        );
      }
      const constant = (on, name) =>
        `${swiftName(on.id)}.${constantOf(foam, on.getAxiomByName(name))}`;
      const link = pairs ?
        `of: ${swiftName(of.id)}.self, junctionDAOKey: ${text(a.junctionDAOKey)}, junction: ${swiftName(pairs.id)}.self, sourceProperty: ${constant(pairs, a.sourceProperty)}, targetProperty: ${constant(pairs, a.targetProperty)}` :
        `targetProperty: ${constant(of, a.targetPropertyName)}`;
      const missing = pairs ?
        missingInJunction(pairs, [ a.sourceProperty, a.targetProperty ]) :
        missingInReference(of.getAxiomByName(a.targetPropertyName));
      if ( missing ) functions.leaveOut(`${p.name}.New`, missing);
      return `    Relationship(${text(p.name)}, label: ${text(p.label)}, daoKey: ${text(a.targetDAOKey)}, ${link}${missing ? ', canCreate: false' : ''})`;
    }).filter(Boolean);
}

/** Why a new row cannot keep its reference to the record; null when it can. */
function missingInReference(p) {
  // foam3's PermissionedPropertyDAO saves the row and clears the property, and
  // does not refuse
  if ( p.writePermissionRequired ) {
    return `a person needs a permission to write \`${p.name}\``;
  }
  return travels(p) ? null : `\`${p.name}\` does not travel`;
}

/**
 * Why a row of a junction class cannot be saved from its two ids alone; null
 * when it can.
 */
function missingInJunction(junction, ids) {
  // with another id, a second try would make a second row
  if ( String(
    [ ...junction.ID.propNames || [] ].sort()
  ) !== String([ ...ids ].sort()) ) {
    return `the id of ${junction.name} is not its two ids`;
  }
  const problems = junction.create(
    Object.fromEntries(ids.map(name => [ name, 1 ]))
  ).errors_ ||
    [];
  return problems.length ?
    `${junction.name} also needs ${problems.map(([ p ]) => `\`${p.name}\``).join(' and ')}` :
    null;
}

/**
 * The columns of a list. As on the web, a model that names none shows all that
 * is not hidden.
 */
function columnsOf(foam, cls, functions) {
  const shown = functions.properties.filter(p => ! p.hidden);
  const named = name => {
    const axiom = cls.getAxiomByName(name);
    return axiom &&
      axiom.columns &&
      axiom.columns
        .map(name => shown.find(p => p.name === name))
        .filter(Boolean);
  };
  const table = named('tableColumns') || shown;
  // foam3 searches every text of a row; the phone searches the columns that a
  // person can see, and that the server has
  const search = named('searchColumns') || table;
  return {
    table,
    search: search.filter(p =>
      p.swiftType === 'String' &&
      ! foam.lang.Reference.isInstance(p) &&
      ( travels(p) || p.javaGetter ))
  };
}

/**
 * The name of a row (toSummary). `return this.note || this.quote;` is as short
 * in Swift, and a list needs many names. Any other body runs as a model
 * function. When the phone cannot run it, and in a class without a toSummary,
 * the name is the id. A swiftCode is a method like any other.
 */
function writeSummary(foam, cls, functions) {
  const method = cls.getAxiomByName('toSummary');
  if ( ! method ||
    method.swiftCode ||
    method === foam.lang.FObject.getAxiomByName('toSummary') ) {
    return '';
  }
  const body = String(method.code).replace(/^[^{]*\{\s*|\s*\}\s*$/g, '');
  const names = /^return this\.\w+( \|\| this\.\w+)*;?$/.test(body) ?
    [ ...body.matchAll(/this\.(\w+)/g) ].map(m => m[1]) :
    [];
  const isText = names.length &&
    names.every(name => functions.properties.some(p =>
      p.name === name && p.swiftType === 'String'));
  const written = name => `  public func toSummary() -> String { ${name} }\n`;
  if ( isText ) {
    return '\n' +
      written(
        names.map(named).reduceRight(
          (rest, name) => rest ? `${name}.isEmpty ? ${rest} : ${name}` : name,
          ''
        )
      );
  }
  const summary = functions.write('toSummary', method.code);
  return summary ?
    `\n  private static let summaryFunction = ${summary}\n${written('summary(from: Self.summaryFunction)')}` :
    '';
}

module.exports = {
  shownAs,
  warnOfProperties,
  writeSections,
  writeRelationships,
  columnsOf,
  writeSummary
};
