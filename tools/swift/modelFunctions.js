/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// The JavaScript functions and the queries of a model: when a field, a section
// or a button shows, what may be saved, and the value of a property that is
// worked out from others. The phone runs each as it is in the model. This file
// takes along what a function names: the enums, messages, constants and helper
// functions, and what those name in turn. A function that names more than that
// is not written, and the build warns about it.
const fs = require('node:fs');
const path = require('node:path');
const uglify = require('uglify-js');
const { constantOf, travels } = require('./names');

// without the licence comment: this text goes to the phone
const TOP = fs.readFileSync(
  path.join(__dirname, 'callModelFunction.js'),
  'utf8'
).replace(
  /^\/\*\*[\s\S]*?\*\/\s*/,
  ''
);
const IN_JAVASCRIPT = new Set([
  'Array', 'Boolean', 'Date', 'Error', 'Infinity', 'Intl', 'JSON', 'Map',
  'Math', 'NaN', 'Number', 'Object', 'RegExp', 'Set', 'String', 'isFinite',
  'isNaN', 'parseFloat', 'parseInt', 'undefined'
]);
const IN_TOP = new Set([ 'same', 'order', 'has' ]);

const isClass = value =>
  !! ( value && value.model_ && value.id && value.getAxiomByName );

/**
 * A function as an expression, with its tree. A method can be written in its
 * class without the word `function`.
 */
function read(code) {
  if ( code.constructor.name !== 'Function' ) throw new Error('it is async');
  const parse = text => {
    const tree = uglify.parse(`(${text})`, {});
    tree.figure_out_scope({});
    return { text, tree };
  };
  const text = String(code);
  return parse(
    /^(function\b|\(|\w+\s*=>)/.test(text) ? text : 'function ' + text
  );
}

/**
 * Whether `this` goes to a function as its `this`, and the code of that
 * function is read here too: `this.isLong.call(this)`, `function()
 * {…}.bind(this)` and `list.some(function() {…}, this)`. `isRow` says that a
 * node is the row.
 */
function isHandedOn(node, call, isRow) {
  if ( ! ( call instanceof uglify.AST_Call &&
    call.expression instanceof uglify.AST_Dot ) ) return false;
  const { property, expression } = call.expression,
        place = call.args.indexOf(node),
        isWritten = f => f instanceof uglify.AST_Lambda;
  if ( [ 'apply', 'bind', 'call' ].includes(property) ) {
    return place === 0 && ( isWritten(expression) ||
      expression instanceof uglify.AST_Dot && isRow(expression.expression) );
  }
  return place === 1 && isWritten(call.args[0]) && [
    'every', 'filter', 'find', 'findIndex', 'flatMap', 'forEach', 'map', 'some'
  ].includes(property);
}

/**
 * `names` is [ 'foam', 'u2', 'DisplayMode', 'RW' ] for each thing that the
 * function names, and [ 'this', 'NO_NAME' ] for what it uses of its row. An
 * argument of the function is a property of the row: `args` has their names.
 * `isOpen`: the value goes on to where the names read from it cannot be seen,
 * as in `const { a } = x`, `x[key]` and `y = x`.
 */
function namesIn(tree, args = []) {
  const found = [],
        shorter = new Map(),
        assigned = new Set(),
        walk = visit =>
          tree.walk(
            new uglify.TreeWalker(function(node) { visit(node, this); })
          );
  // `this.a.b` as [ 'a', 'b' ], and the node above it
  const after = (node, walker) => {
    const parts = [];
    let up = 0, at = node, over = walker.parent();
    for ( ; over instanceof uglify.AST_Dot &&
      over.expression === at ; at = over, over = walker.parent(++up) ) {
      parts.push(over.property);
    }
    return { parts, at, over };
  };
  const chain = (node, walker) => {
    if ( node instanceof uglify.AST_This ) return [ 'this' ];
    if ( ! ( node instanceof uglify.AST_SymbolRef ) ) return null;
    return shorter.get(node.definition()) ||
      ( node.definition().undeclared ? [ node.name ] : null );
  };
  const isRow = node => {
    const names = chain(node);
    return !! names && names.length === 1 && names[0] === 'this';
  };
  const collect = visit => walk((node, walker) => {
    const start = chain(node, walker);
    if ( ! start ) return;
    const { parts, at, over } = after(node, walker),
          names = [ ...start, ...parts ],
          isBare = names.length === 1 && names[0] === 'this';
    // var Mode = foam.u2.DisplayMode;
    const isNamed = over instanceof uglify.AST_VarDef &&
      over.name instanceof uglify.AST_SymbolDeclaration &&
      ( names.length > 1 || isBare );
    // a second name for a part of the row stands for it only while it keeps
    // that value
    const isShortName = isNamed && ( start[0] !== 'this' ||
      over.name.definition().orig.length === 1 &&
      ! assigned.has(over.name.definition()) );
    if ( isBare && isHandedOn(at, over, isRow) ) return;
    const isOpen = isNamed && ! isShortName ||
      over instanceof uglify.AST_VarDef &&
        over.name instanceof uglify.AST_Destructured ||
      over instanceof uglify.AST_Assign && over.right === at ||
      over instanceof uglify.AST_Sub && over.expression === at;
    visit(names, isShortName && over.name.definition(), isOpen);
  });
  walk(node => node instanceof uglify.AST_Assign &&
    node.left instanceof uglify.AST_SymbolRef &&
    assigned.add(node.left.definition()));
  tree.body[0].body.argnames.forEach((name, i) =>
    args[i] &&
    name.definition &&
    shorter.set(name.definition(), [ 'this', args[i] ]));
  collect((names, definition) => definition && shorter.set(definition, names));
  collect((names, definition, isOpen) =>
    definition || found.push({ names, isOpen }));
  return found;
}

/**
 * A value as JavaScript text, such as a number, a pattern or a list of those;
 * null for one that cannot be written as text.
 */
function plain(value) {
  if ( value instanceof RegExp || typeof value === 'number' ) {
    return String(value);
  }
  if ( value === null || [ 'string', 'boolean' ].includes(typeof value) ) {
    return JSON.stringify(value);
  }
  const isList = Array.isArray(value);
  // the classes of a package are properties that Object.keys does not list
  if ( ! isList &&
    ( ! value ||
      Object.getPrototypeOf(value) !== Object.prototype ||
Object.keys(value).length !== Object.getOwnPropertyNames(value).length ) ) {
    return null;
  }
  const parts = Object.entries(value).map(([ key, v ]) => [ key, plain(v) ]);
  if ( parts.some(([ , text ]) => text === null) ) return null;
  return isList ?
    `[${parts.map(([ , text ]) => text).join(', ')}]` :
    `{${parts.map(([ key, text ]) => `${JSON.stringify(key)}: ${text}`).join(', ')}}`;
}

/**
 * What makes an answer fit the Swift type of its property: JavaScript lets a
 * Boolean be a text, and an Int a half.
 */
const TYPED = { Bool: 'Boolean', Int: 'Math.trunc' };

/**
 * foam3's query language as JavaScript: `chosen exists` is `has(this.chosen)`.
 */
function writeQuery(foam, q) {
  const compared = {
    Eq: 'same(A, B)',
    Neq: '! same(A, B)',
    Lt: 'order(A, B) < 0',
    Lte: 'order(A, B) <= 0',
    Gt: 'order(A, B) > 0',
    Gte: 'order(A, B) >= 0'
  };
  const write = e => {
    const name = e && e.cls_ && e.cls_.name;
    if ( foam.lang.Property.isInstance(e) ) return 'this.' + e.name;
    if ( name === 'Constant' ) {
      return e.value && e.value.cls_ && e.value.cls_.VALUES ?
        `${e.value.cls_.id}.${e.value.name}` :
        plain(e.value) || unknown(name);
    }
    if ( name === 'And' || name === 'Or' ) {
      return `( ${e.args.map(write).join(name === 'And' ? ' && ' : ' || ')} )`;
    }
    if ( name === 'Not' ) return `! ( ${write(e.arg1)} )`;
    if ( name === 'Has' ) return `has(${write(e.arg1)})`;
    if ( compared[name] ) {
      // in one pass, because the name of a property can have an A or a B
      return compared[name].replace(
        /[AB]/g,
        side => write(side === 'A' ? e.arg1 : e.arg2)
      );
    }
    return unknown(name);
  };
  const unknown = name => { throw new Error(`its query has a ${name}`); };
  return write(q);
}

/**
 * The functions of an app's models, and all that they name. `warn` is called
 * with each one that the phone cannot run. `only` has, by class, the names of
 * the properties that the app takes; of a class that is not in it, the app
 * takes all.
 */
function modelFunctions(foam, warn, only = new Map()) {
  const lines = new Map(),
        functions = new Map(),
        workedOut = new Map(),
        factories = new Map(),
        // the properties that each written function reads
        readBy = new Map(),
        BUSY = Symbol('busy');
  // What the function that is being written needs so far. It goes into the
  // script only with the function itself.
  let mine = new Map();
  const put = (where, text) =>
    mine.set(where, `put(${JSON.stringify(where)}, ${text});`);
  const link = (where, target) =>
    mine.set(
      where,
      `link(${JSON.stringify(where)}, ${JSON.stringify(target)});`
    );
  const refuse = (id, why) => {
    warn(`${id}: the phone cannot run this function, because ${why}`);
    return null;
  };

  const isTaken = (cls, p) =>
    ! only.get(cls.id) || only.get(cls.id).includes(p.name);

  /**
   * What the phone has of a class: what travels, and what it can work out
   * itself.
   */
  const propertiesOf = cls =>
    cls.getAxiomsByClass(foam.lang.Property).filter(p =>
      isTaken(cls, p) && ( travels(p) || workOut(cls, p) ));

  /**
   * The function that works a property out: its `expression`, or a `getter`
   * that the model itself gives it. null when it has none, or one that the
   * phone cannot run. foam3 gives relationships and ids of several parts a
   * getter as well; those are not on the phone. A nested record is not worked
   * out: to call a function with it, the phone would read all that the new
   * record works out, and so on without an end.
   */
  function workOut(cls, p) {
    const which = p.hasOwnProperty('getter') && p.getter ?
            'getter' :
            'expression',
          code = p[which],
          id = `${cls.id}.${p.name}`,
          name = `${p.name}.${which}`;
    if ( ! code ) return null;
    if ( workedOut.get(id) === BUSY ) throw new Error('it reads itself');
    if ( ! workedOut.has(id) ) {
      workedOut.set(id, BUSY);
      workedOut.set(
        id,
        isNested(p) ?
          refuse(`${cls.id}.${name}`, 'its value is a whole object') :
          write(
            cls,
            name,
            code,
            foam.Function.argNames(code),
            TYPED[p.swiftType]
          )
      );
    }
    return workedOut.get(id);
  }

  /**
   * What a value of an enum has on the phone: its name, ordinal and label, and
   * what this enum adds to those.
   */
  function propertiesOfEnum(cls) {
    const ofEveryEnum = foam.lookup('foam.lang.AbstractEnum');
    const added = cls
      .getAxiomsByClass(foam.lang.Property)
      .map(p => p.name)
      .filter(name => ! ofEveryEnum.getAxiomByName(name));
    return [
      'name',
      'ordinal',
      'label',
      ...added.filter(name => cls.VALUES.every(v =>
        v[name] === undefined || plain(v[name]) !== null))
    ];
  }

  function takeEnum(cls) {
    if ( mine.has(cls.id) ) return;
    const valueOf = v =>
      plain(
        Object.fromEntries(
          propertiesOfEnum(cls)
            .filter(name => v[name] !== undefined)
            .map(name => [ name, v[name] ])
        )
      );
    mine.set(
      cls.id,
      `defineEnum(${JSON.stringify(cls.id)}, [\n${cls.VALUES.map(v => '  ' + valueOf(v)).join(',\n')}\n]);`
    );
  }

  const isNested = p =>
    foam.lang.FObjectProperty.isInstance(p) ||
    foam.lang.FObjectArray.isInstance(p);
  const classIn = p =>
    p.of && ( isClass(p.of) ? p.of : foam.lookup(p.of.id || p.of, true) );

  /**
   * A function may read the properties of an enum or of a nested record. Their
   * methods are not on the phone.
   */
  function checkUsed(p, [ name ]) {
    const cls = classIn(p),
          isRow = foam.lang.FObjectProperty.isInstance(p),
          isEnum = foam.lang.Enum.isInstance(p);
    if ( ! name || ! cls || ! isRow && ! isEnum ) return;
    if ( ! ( isEnum ?
      [ ...propertiesOfEnum(cls), 'toString' ] :
      propertiesOf(cls).map(nested => nested.name) ).includes(
      name
    ) ) {
      throw new Error(`it uses ${p.name}.${name}`);
    }
  }

  /**
   * The enums of a property, its own or those in its nested records: a function
   * can use them only when the script has them.
   */
  function takeEnums(p, before = new Set()) {
    const cls = classIn(p);
    if ( foam.lang.Enum.isInstance(p) ) return takeEnum(cls);
    if ( ! cls || before.has(cls) || ! isNested(p) ) return;
    before.add(cls);
    propertiesOf(cls).forEach(nested => takeEnums(nested, before));
  }

  /**
   * Takes what `parts` leads to from an object that is there under the name
   * `where`.
   */
  function takeFrom(object, where, parts) {
    if ( isClass(object) && object.VALUES ) return takeEnum(object);
    if ( ! parts.length ) throw new Error(`it uses all of ${where}`);
    const [ name, ...rest ] = parts,
          value = object[name],
          there = `${where}.${name}`;
    if ( value === undefined ) throw new Error(`it uses ${there}`);
    if ( ! isClass(value) &&
      ( typeof value === 'function' || plain(value) !== null ) ) {
      return takeValue(value, there, names => takeFrom(object, where, names));
    }
    takeFrom(value, there, rest);
  }

  function takeValue(value, where, takeOwn) {
    if ( mine.has(where) ) return;
    if ( typeof value !== 'function' ) {
      const text = plain(value);
      if ( text === null ) throw new Error(`it uses ${where}`);
      return put(where, text);
    }
    const { text, tree } = read(value);
    put(where, text);
    takeNames(tree, takeOwn);
  }

  function takeNames(tree, takeOwn, args) {
    namesIn(tree, args).forEach(({ names: [ first, ...parts ], isOpen }) => {
      if ( first === 'this' ) return takeOwn(parts, isOpen);
      if ( IN_JAVASCRIPT.has(first) || IN_TOP.has(first) ) return;
      if ( ! globalThis[first] || ! parts.length ) {
        throw new Error(`it uses ${first}`);
      }
      takeFrom(globalThis[first], first, parts);
    });
  }

  /**
   * What a function uses of `this`, its row: a property is read, and all else
   * is taken along. The factory of a property, `made`, only reads the values of
   * the others, so it calls no method.
   */
  function ofRow(cls, reads, made) {
    const own = (parts, isOpen) => {
      const [ name, ...rest ] = parts,
            axiom = name && cls.getAxiomByName(name),
            there = `${cls.id}.prototype.${name}`;
      if ( ! name ) {
        throw new Error('it uses `this` in a way that the phone cannot follow');
      }
      if ( name === 'cls_' ) {
        link(there, cls.id);
        return takeFrom(cls, cls.id, rest);
      }
      if ( foam.lang.Property.isInstance(axiom) ) {
        if ( name === made ) throw new Error('it reads itself');
        reads.add(name);
        // not all of an enum or of a nested record is on the phone
        if ( isOpen && ! rest.length && ( foam.lang.Enum.isInstance(axiom) ||
          foam.lang.FObjectProperty.isInstance(axiom) ) ) {
          throw new Error(
            `it reads from \`${name}\` in a way that the phone cannot follow`
          );
        }
        return checkUsed(axiom, rest);
      }
      if ( foam.lang.Requires.isInstance(axiom) ) {
        link(there, axiom.path);
        return takeFrom(foam.lookup(axiom.path), axiom.path, rest);
      }
      if ( ! axiom ) throw new Error(`it uses this.${name}`);
      if ( made && foam.lang.AbstractMethod.isInstance(axiom) ) {
        throw new Error(`it calls the method \`${name}\``);
      }
      takeValue(
        foam.lang.AbstractMethod.isInstance(axiom) ?
          axiom.code :
          cls.prototype[name],
        there,
        own
      );
    };
    return own;
  }

  /**
   * Writes one function and returns the Swift for it, `ModelFunction("…", in:
   * .model, reads: [STATUS])`; null when the phone cannot run it.
   */
  function write(cls, name, code, args, typed, made) {
    const reads = new Set(args), id = `${cls.id}.${name}`, above = mine;
    mine = new Map();
    try {
      const { text, tree } = read(code);
      takeNames(tree, ofRow(cls, reads, made), args);
      const properties = cls.getAxiomsByClass(foam.lang.Property).filter(
        p => reads.has(p.name)
      );
      const isThere = p => isTaken(cls, p) && ( workOut(cls, p) || travels(p) );
      const unknown = [ ...reads ].find(name =>
        ! properties.some(p => p.name === name && isThere(p)));
      if ( properties.some(p => p.name === unknown) ) {
        throw new Error(
          `it reads the property \`${unknown}\`, which the phone does not have (it is transient, or the app's \`only\` list leaves it out)`
        );
      }
      if ( unknown ) {
        throw new Error(
          `it reads \`${unknown}\`, which is not a property of the model`
        );
      }
      const empty = made && properties.find(p => ! isFilled(cls, p));
      if ( empty ) {
        throw new Error(
          `it reads the property \`${empty.name}\`, whose own factory the phone cannot run`
        );
      }
      properties.forEach(p => takeEnums(p));
      readBy.set(id, properties);
      mine.forEach((line, where) => lines.set(where, line));
      functions.set(
        id,
        `defineFunction(${[ id, cls.id, args ].map(v => JSON.stringify(v)).join(', ')}, ${text}${typed ? ', ' + typed : ''});`
      );
      return `ModelFunction(${JSON.stringify(id)}, in: .model, reads: [${properties.map(p => constantOf(foam, p)).join(', ')}])`;
    } catch (e) {
      return refuse(id, e.message);
    } finally {
      mine = above;
    }
  }

  /**
   * What a new row starts with, where the model itself gives the property a
   * `factory`. Some classes of foam3 have one too, such as StringArray: that
   * one only makes an empty value.
   */
  function writeFactory(cls, p) {
    if ( ! p.hasOwnProperty('factory') || ! p.factory || ! travels(p) ) {
      return null;
    }
    const id = `${cls.id}.${p.name}.factory`;
    if ( factories.get(id) === BUSY ) throw new Error('it reads itself');
    if ( ! factories.has(id) ) {
      factories.set(id, BUSY);
      factories.set(
        id,
        isNested(p) ? refuse(id, 'its value is a whole object') :
        p.factory.length ? refuse(id, 'it has an argument') :
        write(cls, `${p.name}.factory`, p.factory, [], typeOf(p), p.name)
      );
    }
    return factories.get(id);
  }

  /**
   * Whether a new row has what FOAM gives it here, when a factory reads it. It
   * has not when the phone cannot run the factory of the property, or of one
   * that the property is worked out from.
   */
  function isFilled(cls, p) {
    if ( p.hasOwnProperty('factory') && p.factory && travels(p) ) {
      return !! writeFactory(cls, p);
    }
    return ! workOut(cls, p) ||
      [ 'getter', 'expression' ].every(which =>
        ( readBy.get(`${cls.id}.${p.name}.${which}`) || [] ).every(read =>
          isFilled(cls, read)));
  }

  /** As foam.lang.Date does: a day is noon in Greenwich. */
  const typeOf = p =>
    foam.lang.Date.isInstance(p) && ! foam.lang.DateTime.isInstance(p) ?
      'day' :
      TYPED[p.swiftType];

  /** The functions of one model. */
  function of(cls) {
    return {
      properties: propertiesOf(cls),
      propertiesOf,
      takes: p => isTaken(cls, p),
      workOut: p => workOut(cls, p),
      /** Warns of something in the model as a whole. */
      say: what => warn(`${cls.id}: ${what}`),
      /** Warns that something of the model is not on the phone, and why. */
      leaveOut(name, why) {
        warn(`${cls.id}.${name}: not generated, because ${why}`);
        return null;
      },
      /**
       * Replaces a function that reads nothing, such as `function() { return
       * true; }`, with its result.
       */
      settle(code) {
        if ( typeof code !== 'function' ||
          code.length ||
          code.constructor.name !== 'Function' ) {
          return code;
        }
        return namesIn(read(code).tree).length ? code : code();
      },
      /** foam3 takes a function, or its arguments and a function. */
      write(name, code) {
        const [ args, run ] = Array.isArray(code) ?
          code :
          [ foam.Function.argNames(code), code ];
        return write(cls, name, run, args);
      },
      writeFactory: p => writeFactory(cls, p),
      /** What may be saved: the model's own function, then its queries. */
      writeChecks(p) {
        const queries = ( p.validationPredicates || [] ).map((v, i) => {
          const name = `${p.name}.validationPredicates${i || ''}`;
          try {
            const query = writeQuery(
              foam,
              foam.parse.FScriptParser
                .create({ of: cls, thisValue: p })
                .parseString(v.query)
            );
            const message = plain(
              v.errorMessage && cls[v.errorMessage] || v.errorString
            );
            return write(
              cls,
              name,
              new Function(`if ( ! ( ${query} ) ) return ${message};`),
              []
            );
          } catch (e) {
            return refuse(`${cls.id}.${name}`, e.message);
          }
        });
        return [
          p.validateObj && this.write(`${p.name}.validateObj`, p.validateObj),
          ...queries
        ].filter(
          Boolean
        );
      }
    };
  }

  return {
    of,
    propertiesOf,
    get isEmpty() { return ! functions.size; },
    get script() {
      return [ TOP, ...lines.values(), ...functions.values() ].join('\n');
    }
  };
}

/**
 * The script of the functions, in Swift. The text of each function is as in its
 * model.
 */
function writeModelFunctions(functions) {
  const quotes = '#'.repeat(
    1 +
    Math.max(
      0,
      ...[ ...functions.script.matchAll(/(?:"""|\\)(#*)/g) ].map(m =>
        m[1].length)
    )
  );
  return `/// The JavaScript functions of the models, with the enums, messages and helpers that those functions name.
extension ModelFunctions {
  static let model = ModelFunctions(${quotes}"""
${functions.script}
"""${quotes})
}
`;
}

module.exports = { modelFunctions, writeModelFunctions };
