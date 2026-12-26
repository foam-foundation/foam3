/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// The start of the script with an app's model functions
// (tools/swift/modelFunctions.js). It runs on the phone before those functions,
// and the phone calls `callModelFunction`.
var enums = {}, functions = {};

/**
 * put('foam.core.auth.User.SYSTEM_USER_ID', 1): the name is there for the
 * functions, as in FOAM.
 */
function put(path, value) {
  var parts = path.split('.'), name = parts.pop();
  parts.reduce(
    function(at, part) { return at[part] = at[part] || {}; },
    globalThis
  )[name] = value;
}

/**
 * A second name for something that may be put later, such as a class in the
 * model's `requires`.
 */
function link(path, target) {
  var parts = path.split('.'), name = parts.pop();
  put(path, null);
  Object.defineProperty(at(parts.join('.')), name, {
    get: function() { return at(target); }
  });
}

function at(path) {
  return path.split('.').reduce(
    function(o, part) { return o && o[part]; },
    globalThis
  );
}

/**
 * The values of an enum. Each is there once, so `===` works, and as text each
 * is its name, so `== 'CLOSED'` does too. In an answer it has its class, as a
 * date does.
 */
function defineEnum(path, values) {
  function toString() { return this.name; }
  function toJSON() {
    return { class: path, ordinal: this.ordinal, name: this.name };
  }
  enums[path] = {};
  values.forEach(function(v) {
    enums[path][v.ordinal] = v;
    v.toString = toString;
    v.toJSON = toJSON;
    put(path + '.' + v.name, v);
  });
}

/**
 * `typed` makes the answer fit the type of a property, for a function that
 * works one out.
 */
function defineFunction(name, of, args, code, typed) {
  functions[name] = {
    of: of,
    args: args,
    code: code,
    typed: typed || function(v) { return v; }
  };
}

Date.prototype.toJSON = function() {
  return { class: '__Timestamp__', value: this.getTime() };
};

/** The day of a time, as foam.lang.Date has it: at noon in Greenwich. */
function day(v) {
  return v instanceof Date && v % 86400000 !== 43200000 ?
    new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate(), 12)) :
    v;
}

/** A date and an enum travel with their class, as in a query. */
function revive(_, v) {
  if ( ! v || ! v.class ) return v;
  return v.class === '__Timestamp__' ?
    new Date(v.value) :
    enums[v.class] ? enums[v.class][v.ordinal] : v;
}

/**
 * The answer of a function for a row. The row and the answer are JSON as text.
 */
function callModelFunction(name, row) {
  var f = functions[name],
      data = Object.assign(
        Object.create(at(f.of + '.prototype') || null),
        JSON.parse(row, revive)
      );
  return JSON.stringify(
    f.typed(f.code.apply(data, f.args.map(function(arg) { return data[arg]; })))
  ) ||
    'null';
}

// What a query in foam3's query language compares with (foam.util.equals and
// compare, and Has)
function same(a, b) {
  return a === b ||
    a == null && b == null ||
    a instanceof Date && b instanceof Date && + a === + b;
}
function order(a, b) {
  if ( a && a.ordinal !== undefined && b && b.ordinal !== undefined ) {
    return a.ordinal - b.ordinal;
  }
  if ( a == null || b == null ) {
    return ( a == null ? 0 : 1 ) - ( b == null ? 0 : 1 );
  }
  return a < b ? -1 : a > b ? 1 : 0;
}
function has(v) {
  return ! ( v === 0 ||
    v == null ||
    v === '' ||
    Array.isArray(v) && ! v.length );
}
