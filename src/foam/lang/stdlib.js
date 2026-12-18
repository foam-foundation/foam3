/**
 * @license
 * Copyright 2016 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// This must be declared as the first foam.LIB() using { name: ..., code: ... }
// method syntax because foam.LIB() may invoke foam.Function.getName() on
// methods declared using function methodName(...) { ... }.
foam.LIB({
  name: 'foam.Function',

  methods: [
    {
      name: 'getName',
      code: (function named() {}).name === 'named' ?
        function(method) { return method.name; } :
        function(method) {
          if (typeof method !== 'function') return method.name;

          // IE11 does not support named functions. Extract name with
          // f.toString().
          var match = method.toString().
              match(/^function\s+([A-Za-z_$][0-9A-Za-z_$]*)\s*\(/);
          foam.assert(match, 'Unable to deduce method name from function');
          return match[1];
        }
    },
    {
      name: 'isArrow',
      code: function(f) {
        return ! f.hasOwnProperty('prototype');
      }
    },
    {
      name: 'assertNotArrow',
      code: function(f) {
        // Choose your level of debugging:
//        console.warn('Invalid use of arrow function in fluent method.');
//        if ( foam.Function.isArrow(f) ) debugger;
//        foam.assert(! foam.Function.isArrow(f), 'Illegal use of arrow function in fluent method.');
      }
    }
  ]
});


/**
  Rather than extending built-in prototypes, we create flyweight versions.

  This has a number of advantages:
  1. It avoids conflicts with other libraries which might also extend built-in
     types with methods with the same names but different semantics.
  2. It is >10X faster (in V8) to call a flyweight method than a Method added
     to the prototypes of String or Number. This is because calling an added
     method on those types promotes the object from a primitive string or number
     to a String or Number object.  Creating the object takes time and creates a
     new object that will need to be GC'ed.
  3. It lets us effectively add methods to built-in special values like
     true, false, null, and undefined. This avoids the need for null-pointer
     checks.
  4. It avoids the proliferation of large ===/typeof/isInstance/instanceof blocks
     throughout the rest of the code.
  5. It provides a consistent method for checking an object's type, since each
     type flyweight has an .isInstance() method which abstracts the underlying detection
     mechanism.
  6. It makes the future implementation of multi-methods much easier.
*/

/**
 * Each of these flyweight types follows a standard interface.
 *
 * <pre>
 * interface Type {
 *   // Returns true if the given object is of this type.
 *   // example: foam.String.isInstance('hello') -> true
 *   isInstance(o) -> Boolean
 *
 *   // Returns a deep clone of o, if the type supports it.
 *   clone(o);
 *
 *   // Returns true if a and b are equivalent.
 *   equals(a, b) -> Boolean
 *
 *   // Returns -1, 0 or 1 as a comparsion of the two types.
 *   // -1 means that 'a' is considered smaller that 'b'
 *   // 0 means that and 'a' and 'b' are considered equivalent
 *   // 1 means that 'a' is considered larger than 'b'
 *   compare(a, b) -> Int
 *
 *   // Returns a hash of 'a' useful for hash tables
 *   hashCode(a) -> Int
 *
 *   // Returns true if the two values are the same instance
 *   // or the same value for primitive types.
 *   is(a, b) -> Boolean
 * }
 */

foam.LIB({
  name: 'foam.Undefined',
  methods: [
    function isInstance(o) { return o === undefined; },
    function is(a, b) { return b === undefined; },
    function clone(o) { return o; },
    function equals(_, b) { return b === undefined; },
    function compare(_, b) { return b === undefined ? 0 : 1; },
    function hashCode() { return -2; }
  ]
});


foam.LIB({
  name: 'foam.Null',
  methods: [
    function isInstance(o) { return o === null; },
    function is(a, b) { return b === null; },
    function clone(o) { return o; },
    function equals(_, b) { return b === null; },
    function compare(_, b) { return b === null ? 0 : 1; },
    function hashCode() { return -3; }
  ]
});


foam.LIB({
  name: 'foam.Boolean',
  methods: [
    function isInstance(o) { return typeof o === 'boolean'; },
    function is(a, b) { return a === b; },
    function clone(o) { return o; },
    function equals(a, b) { return a === b; },
    function compare(a, b) {
      if ( ! foam.Boolean.isInstance(b) ) return 1;
      return a ? (b ? 0 : 1) : (b ? -1 : 0);
    },
    function hashCode(o) { return o ? 1 : -1; }
  ]
});


foam.LIB({
  name: 'foam.Promise',
  methods: [
    {
      name: 'inOrder',
      documentation: `
        Performs fn for each value in arry, adding each return value of fn to a
        Promise chain.
      `,
      code: function inOrder(arry, fn, opt_parentPromise) {
        var parentPromise = opt_parentPromise || Promise.resolve();
        return arry.reduce((p, v) => p.then(() => fn(v)), parentPromise);
      }
    }
  ]
});


foam.LIB({
  name: 'foam.Function',

  methods: [
    function isInstance(o) { return typeof o === 'function'; },
    function is(a, b) { return a === b },
    function clone(o) { return o; },
    function equals(a, b) { return b ? a.toString() === b.toString() : false; },
    function compare(a, b) {
      if ( ! foam.Function.isInstance(b) ) return 1;
      return b ? foam.String.compare(a.toString(), b.toString()) :  1;
    },
    function hashCode(o) { return foam.String.hashCode(o.toString()); },

    /**
     * Decorates the function 'f' to cache the return value of 'f' when
     * called in the future. Also known as a 'thunk'.
     */
    function memoize0(/* Function */ f) {
      var set = false, cache;
      var ret = foam.Function.setName(
        function() {
          if ( ! set ) {
            set = true;
            cache = f();
          }
          return cache;
        },
        'memoize0(' + f.name + ')');
      ret.toString = function() {
        return f.toString();
        return `foam.Function.memoize0(${f.toString()})`
      };
      ret.args = []
      return ret;
    },

    /**
     * Decorates the function 'f' to cache the return value of 'f' when called
     * with a particular value for its first argument.
     */
    function memoize1(/* Function */ f) {
      var cache = {};
      var ret = foam.Function.setName(
        function(key) {
          foam.assert(
            arguments.length === 1,
            'Memoize1\'ed functions must take exactly one argument.');

          var mKey =
              key === null      ? '___null___'      :
              key === undefined ? '___undefined___' :
              key ;

          if ( ! cache.hasOwnProperty(mKey) ) cache[mKey] = f.call(this, key);

          return cache[mKey];
        },
        'memoize1(' + f.name + ')');
      ret.toString = function() {
        return f.toString();
        return `foam.Function.memoize1(${f.toString()})`
      };
      ret.args = [];
      return ret;
    },

    /**
     * Set a function's name for improved debugging and profiling
     *
     * Returns the given function.
     */
    function setName(f, name) {
      Object.defineProperty(f, 'name', { value: name, configurable: true });
      return f;
    },

    /** Convenience method to append 'arguments' onto a real array **/
    function appendArguments(a, args, start) {
      start = start || 0;
      for ( var i = start ; i < args.length ; i++ ) a.push(args[i]);
      return a;
    },

    /** Finds the function(...) declaration arguments part. Strips newlines. */
    function argsStr(f) {
      var str = f.toString().replace(/[\r\n]+/g, ' ').trim();

      // Single-arg arrow: `x => ...` (checked first so `async => ...` and `function$ => ...` stay intact)
      var m = str.match(/^([_$\w]+)\s*=>/);
      if ( m ) return m[1];

      // Optional leading `async` keyword: `async function...`, `async (a) =>`, `async x =>`
      if ( /^async[\s(]/.test(str) ) str = str.slice(5).trim();

      // Arrow with parens `(a, b) => ...` or async single-arg arrow `async x => ...`
      m = str.match(/^\(([^)]*)\)\s*=>/) || str.match(/^([_$\w]+)\s*=>/);
      if ( m ) return m[1];

      // Regular or generator function: `function [*] [name](a, b)`
      if ( /^function[\s*(]/.test(str) ) {
        var rest = str.slice(8).trim();
        if ( rest.startsWith('*') ) rest = rest.slice(1).trim();
        rest = rest.replace(/^[_$\w]+\s*/, '');
        m = rest.match(/^\(([^)]*)\)/);
        if ( m ) return m[1];
      }

      /* istanbul ignore next */
      throw new TypeError("foam.Function.argsStr could not parse input function:\n" + ( f ? f.toString() : 'undefined' ) );
    },

    function argNames(f) {
      /**
       * Return a function's arguments as an array.
       * Ex. argNames(function(a,b) {...}) === ['a', 'b']
       **/
      if ( ! this.ARG_NAMES ) this.ARG_NAMES = {};
      var key   = f.toString();
      var value = this.ARG_NAMES[key];
      if ( value ) return foam.Array.clone(value);

      var args = foam.Function.argsStr(key);
      args += ',';

      var ret = [];
      // [ ws /* anything */ ] ws [...]arg_name ws [ /* anything */ ],
      var argMatcher = /(\s*\/\*.*?\*\/)?\s*((?:\.\.\.)?[\w_$]+)\s*(\/\*.*?\*\/)?\s*\,+/g;
      var typeMatch;
      while ( ( typeMatch = argMatcher.exec(args) ) !== null ) {
        ret.push(typeMatch[2]);
      }
      this.ARG_NAMES[key] = foam.Array.clone(ret);
      return ret;
    },

    /** Finds the function(...) declaration and finds the first block comment
      in the function body. */
    function functionComment(f) {
      var match = f.
        toString().
        replace(/\n/g, '_#_%_%_'). // fake newlines
        match(/^function(\s+[_$\w]+|\s*)\(.*?\)(?:\_\#\_\%\_\%\_|\s)*\{(?:\_\#\_\%\_\%\_|\s)*\/\*\*?\s*(.*?)\*?\*\/.*\}/);
      if ( ! match ) {
        return '';
      } else {
        return match[2] && match[2].replace(/_#_%_%_/g, '\n') || '';
      }
    },

    function breakdown(f) {
      var ident          = "([^,\\s\\)]+)";
      var ws             = "\\s*";
      var comment        = "(?:\\/\\*(?:.|\\s)*?\\*\\/)?";
      var skip           = "(?:" + ws + comment + ws + ")*";
      var functionHeader = "(async )?" + "function" + skip + ident + "?" + ws + "\\(";
      var arrowHeader    = "\\(";
      var arg            = "(?:" + skip + ident + skip + ")";
      var nextArg        = "(?:," + skip + arg + ")";
      var argEnd         = skip + "\\)";
      var headerToBody   = skip + "(?:\\=\\>)?" + skip;
      var bodyText       = "((?:.|\\s)*)";
      var body           = "\\{" + bodyText + "\\}";
      var arrowBody      = bodyText;
      var breakdown      = {
        name: '',
        args: [],
        body: ''
      };
      var source         = f.toString();
      var lastIndex      = 0;
      var currentRegex;

      function again() {
        var match = currentRegex.exec(source);
        if ( match ) lastIndex = currentRegex.lastIndex;
        return match;
      }

      function next(e) {
        prep(e);
        return again();
      }

      function prep(e) {
        currentRegex = new RegExp(e, "my");
        currentRegex.lastIndex = lastIndex;
      }

      var isArrow = false;

      var match = next(functionHeader);
      if ( match ) {
        breakdown.async = !! match[1];
        if ( match[2] ) breakdown.name = match[2];
      } else {
        match = next(arrowHeader);
        if ( ! match ) return null;
        isArrow = true;
      }

      match = next(arg);

      if ( match ) {
        breakdown.args.push(match[1]);
        prep(nextArg);
        while ( match = again() ) {
          breakdown.args.push(match[1]);
        }
      }

      match = next(argEnd);
      if ( ! match ) return null;

      if ( ! next(headerToBody) ) return null;

      match = isArrow ? next(arrowBody) : next(body);

      if ( ! match ) return null;
      breakdown.body = match[1];

      return breakdown;
    },

    /**
     * Calls fn, and provides the arguments to fn by looking
     * up their names on source. The 'this' context is either
     * source, or opt_self if provided.
     *
     * If the argument maps to a function on source, it is bound to source.
     *
     * Ex.
     * var a = {
     *   name: 'adam',
     *   hello: function() {
     *     console.blog('Hello ' + this.name);
     *   }
     * };
     * function foo(name, hello) {
     *   console.log('Name is ' + name);
     *   hello();
     * }
     * foam.Function.withArgs(foo, a);
     *
     * Outputs:
     * Name is adam
     * Hello adam
     *
     * This also supports nested properties for FObjects using the $ syntax.
     *
     * Ex.
     * foam.CLASS({
     *   name: 'Foo',
     *   properties: ['str']
     * });
     * foam.CLASS({
     *   name: 'Bar',
     *   properties: [
     *     {
     *       class: 'FObjectProperty',
     *       of: 'Foo',
     *       name: 'foo'
     *     }
     *   ]
     * });
     *
     * var bar = Bar.create({
     *   foo: Foo.create({str: 'Hello!'})
     * });
     * foam.Function.withArgs(function(foo$str) {
     *   console.log(foo$str);
     * }, bar);
     *
     * Outputs:
     * Hello!
     **/
    function withArgs(fn, source, opt_self) {
      var argNames = foam.Function.argNames(fn);
      var args = [];
      for ( var i = 0 ; i < argNames.length ; i++ ) {
        var a = foam.lang.FObject.isInstance(source) &&
                argNames[i].indexOf('$') != -1 ?
          source.slot(argNames[i]).get() :
          source[argNames[i]];
        if ( typeof a === 'function' ) a = a.bind(source);
        args.push(a);
      }
      return fn.apply(opt_self || source, args);
    },

    function closure(fn) {
      /**
         Create a closure which still serializes to its definition.

         var f = foam.Function.closure(function() { var i = 0; return function() { return i++; } });
         f(); -> 0
         f(); -> 1
         f.toString(); -> "foam.Function.closure(function () { var i = 0; return function() { return i++; } })"
      */
      var ret = fn();

      ret.toString = function() { return 'foam.Function.closure(' + fn.toString() + ')'; };

      return ret;
    }
  ]
});


/* istanbul ignore next */
(function() {
  // Disable setName if not supported on this platform.
  try {
    foam.Function.setName(function() {}, '');
  } catch (x) {
    console.warn('foam.Function.setName is not supported on your platform. ' +
                 'Stack traces will be harder to decipher, but no ' +
                 'functionality will be lost');
    foam.LIB({
      name: 'foam.Function',
      methods: [
        function setName(f) { return f; }
      ]
    });
  }
})();


foam.LIB({
  name: 'foam.Number',
  methods: [
    function isInstance(o) { return typeof o === 'number'; },
    function is(a, b) { return foam.Number.compare(a, b) == 0; },
    function clone(o) { return o; },
    function equals(a, b) { return foam.Number.compare(a, b) == 0; },
    function compare(a, b) {
      if ( ! foam.Number.isInstance(b) || ( isNaN(a) && ! isNaN(b)) ) return 1;
      if ( ! isNaN(a) && isNaN(b) ) return -1;
      return a < b ? -1 : a > b ? 1 : 0;
    },
    (function() {
      var bufForHash        = new ArrayBuffer(8);
      var floatArrayForHash = new Float64Array(bufForHash);
      var intArrayForHash   = new Int32Array(bufForHash);

      return function hashCode(n) {
        if ( Number.isInteger(n) ) return n & n; // Truncate to 32 bits.

        floatArrayForHash[0] = n;
        var hash = ((intArrayForHash[0] << 5) - intArrayForHash[0]) +
          intArrayForHash[1];
        return hash & hash; // Truncate to 32 bits.
      };
    })(),
    {
      name: 'clamp',
      code: function(min, value, max) {
        if ( min != null && max == null )
          return Math.max(min, value);
        if ( min == null && max != null )
          return Math.min(value, max);
        if ( min == null && max == null )
          return value;
        return Math.max(Math.min(value, max), min);
      }
    }
  ]
});


foam.LIB({
  name: 'foam.String',
  methods: [
    function isInstance(o) { return typeof o === 'string'; },
    function is(a, b) { return a === b; },
    function clone(o) { return o; },
    function equals(a, b) { return a === b; },
    function compare(a, b) {
      if ( ! foam.String.isInstance(b) ) return 1;
      return b != null ? a.localeCompare(b) : 1 ;
    },
    function hashCode(s) {
      var hash = -4;

      for ( var i = 0 ; i < s.length ; i++ ) {
        var code = s.charCodeAt(i);
        hash = ((hash << 5) - hash) + code;
        hash &= hash; // Truncate to 32 bits.
      }

      return hash;
    },
    {
      name: 'constantize',
      code: foam.Function.memoize1(function(/* String */ str) {
        // convert from from fooBar to FOO_BAR,
        return str.replace(/-/g, '_').replace(/([a-z])([^0-9a-z_])/g, '$1_$2').replace(/\s/g,'').toUpperCase();
      })
    },
    {
      name: 'labelize',
      code: foam.Function.memoize1(function(/* String= */ str) {
        if ( str === '' || str === null || foam.Undefined.isInstance(str) ) return '';

        return this.capitalize(str.replace(/_/g, ' ').replace(/[a-z][A-Z]/g, function(a) {
          return a.charAt(0) + ' ' + a.charAt(1);
        }));
      })
    },
    {
      name: 'capitalize',
      code: foam.Function.memoize1(function(str) {
        foam.assert(typeof str === 'string',
            'Cannot capitalize non-string values.');
        // switchFromProperyName to //SwitchFromPropertyName
        if ( ! str ) return '';
        return str[0].toUpperCase() + str.substring(1);
      })
    },
    {
      name: 'pluralize',
      code: foam.Function.memoize1(function(str) {
        // Ex. Book -> Books, Currency -> Currencies, Kiss -> Kisses
        if ( str.endsWith('s') ) return str + 'es';
        if ( str.endsWith('y') ) return str.substring(0, str.length-1) + 'ies';
        return str + 's';
      })
    },
    {
      /**
       * Takes a key and creates a slot name for it.  Generally key -> key + '$'.
       *
       * For example, if an object has a property called myProperty, the slot
       * name for that will be myProperty$.
       */
      name: 'toSlotName',
      code: foam.Function.memoize1(function toSlotName(key) {
        foam.assert(
          typeof key === 'string',
          'Cannot toSlotName non-string values.  Attempted: ', key);

        return key + '$';
      })
    },
    {
      name: 'toUpperCase',
      code: foam.Function.memoize1(function(str) {
        foam.assert(
          typeof str === 'string',
          'Cannot toUpperCase non-string values.');

        return str.toUpperCase();
      })
    },
    {
      name: 'toLowerCase',
      code: foam.Function.memoize1(function(str) {
        foam.assert(
          typeof str === 'string',
          'Cannot toLowerCase non-string values.');

        return str.toLowerCase();
      })
    },
    {
      name: 'cssClassize',
      code: foam.Function.memoize1(function(str) {
        foam.assert(typeof str === 'string',
            'Cannot cssClassize non-string values.');
        // Turns foam.u2.Foo into foam-u2-Foo
        return str.replace(/\./g, '-');
      })
    },
    function pad(obj, size) {
      // Right pads to size if size > 0, Left pads to -size if size < 0
      return size < 0 ?
        (new Array(-size).join(' ') + obj).slice(size)       :
        (obj + new Array(size).join(' ')).substring(0, size) ;
    },
    function startsWithIC(a, b) {
      foam.assert(typeof a === 'string' && typeof b === 'string',
          'Cannot startsWithIC non-string values.');

      return a.toUpperCase().startsWith(b.toUpperCase());
    },
    function normalize(str) {
      return str.
        normalize("NFD").       // match Java behaviour
        replace(/\p{C}/gu,"").  // remove non-printable
        replace(/\p{M}/gu,"");  // remove accents/diacritics
    },
    (function() {
      var map = {};

      return function intern(val) {
        /** Convert a string to an internal canonical copy. **/
        return map[val] || (map[val] = val.toString());
      };
    })(),
    {
      name: 'applyFormat',
      documentation: `
        Format a string by including delimiter characters to match the specified
        format string, where 'x' represents a character from the input and any
        other character is added to the output literally. The placeholder ('x')
        can be escaped using the the escape character ('\\').

        'placeholder' allows changing the placeholder character from 'x' to
        something else. 'escapeChar' allows changing the character that escapes
        the placeholder character.

        Examples:
          applyFormat('12345', 'xx-xx/x') // 12-34/5
          applyFormat('12345', 'xx\\\\xxx/x') // 12x34/5
          applyFormat('12345', '??x??x?', '?') // 12x34x5
      `,
      code: function applyFormat(string, formatString, placeholder, escapeChar) {
        placeholder   = placeholder || 'x';
        escapeChar    = escapeChar  || '\\';
        var newString = '';
        var escaping  = false;
        var safe      = true;
        formatString.split('').forEach(chr => {
          if ( escaping ) {
            newString += chr;
            escaping = false;
            return;
          }
          if ( chr == escapeChar ) {
            escaping = true;
            return;
          }
          if ( chr == placeholder ) {
            if ( string.length < 1 ) {
              safe = false;
              return;
            }
            newString += string[0];
            string = string.slice(1);
            return;
          }
          newString += chr;
        });
        safe = safe && string.length == 0;
        if ( ! safe ) console.warn('performed foam.String.applyMask with unsafe inputs');
        return newString;
      }
    }
  ]
});


foam.LIB({
  name: 'foam.Array',
  methods: [
    function isInstance(o) { return Array.isArray(o); },
    function is(a, b) { return a === b; },
    function shallowClone(o) {
      /** Returns a shallow copy of this array. */
      var ret = new Array(o.length);
      for ( var i = 0 ; i < o.length ; i++ ) {
        ret[i] = o[i];
      }
      return ret;
    },
    function clone(o) {
      /** Returns a deep copy of this array and its contents. */
      var ret = new Array(o.length);
      for ( var i = 0 ; i < o.length ; i++ ) {
        ret[i] = foam.util.clone(o[i]);
      }
      return ret;
    },
    function diff(a, b) {
      /** Finds elements added (found in other, not in this) and removed
          (found in this, not in other). Repeated values are treated
          as separate elements, but ordering changes are ignored. */
      var added = b.slice(0);
      var removed = [];
      for ( var i = 0 ; i < a.length ; i++ ) {
        for ( var j = 0 ; j < added.length ; j++ ) {
          if ( foam.util.equals(a[i], added[j]) ) {
            added.splice(j, 1);
            j--;
            break;
          }
        }
        if ( j === added.length ) removed.push(a[i]);
      }
      return { added: added, removed: removed };
    },
    function equals(a, b) {
      if ( ! b || ! Array.isArray(b) || a.length !== b.length ) return false;
      for ( var i = 0 ; i < a.length ; i++ ) {
        if ( ! foam.util.equals(a[i], b[i]) ) return false;
      }
      return true;
    },
    function compare(a, b) {
      if ( ! b || ! Array.isArray(b) ) return 1;
      var l = Math.min(a.length, b.length);
      for ( var i = 0 ; i < l ; i++ ) {
        var c = foam.util.compare(a[i], b[i]);
        if ( c ) return c;
      }
      return a.length === b.length ? 0 : a.length < b.length ? -1 : 1;
    },
    function hashCode(a) {
      var hash = -5;

      for ( var i = 0 ; i < a.length ; i++ ) {
        hash = ((hash << 5) - hash) + foam.util.hashCode(a[i]);
      }

      return hash;
    },
    function remove(a, o) {
      for ( var i = 0 ; i < a.length ; i++ ) {
        if ( o === a[i] ) {
          a.splice(i, 1);
        }
      }
    },
    function unique(a, comparator) {
      // Returns a sorted array with all duplicate values removed.
      // Sorting and comparison is done by the "comparator" parameter.
      // If "comparator" is not specified then foam.util.compare will
      // be used.

      var comparator = comparator || foam.util.compare;
      var sorted     = a.sort(comparator);
      return sorted.reduce(function(acc, value) {
        if ( ! acc.length || comparator(acc[acc.length - 1], value) != 0 )
          acc.push(value);

        return acc;
      }, []);
    },
    function filter(a, p) {
      let filtered = [];
      for ( var i = 0 ; i < a.length ; i++ ) {
        if ( p.f(a[i]) ) filtered.push(a[i]);
      }
      return filtered;
    }
  ]
});


foam.LIB({
  name: 'foam.RegExp',
  methods: [
    function isInstance(o) { return o instanceof RegExp; },
    function is(a, b) { return a === b; },
    function clone(o) { return new RegExp(o); },
    function equals(a, b) { return this.compare(a, b) == 0 },
    function compare(a, b) {
      if ( ! foam.RegExp.isInstance(b) ) return 1;
      return foam.String.compare(a.toString(), b.toString());
    },
    // Hash n & n: Truncate to 32 bits.
    function hashCode(d) { foam.String.hashCode(d.toString()) },
  ]
});


// An FObject is a FOAM-Object, the root class for all modeled classes.
foam.LIB({
  name: 'foam.lang.FObject',
  methods: [
    // Can't be an FObject yet because we haven't built the class system yet
    /* istanbul ignore next */
    function isInstance(o) { return false; },
    function clone(o)      { return o ? o.clone() : this; },
    function is(a, b)      { return a === b; },
    function diff(a, b)    { return a.diff(b); },
    function equals(a, b)  { return a.equals(b); },
    function compare(a, b) {
      if ( ! foam.lang.FObject.isInstance(b) ) return 1;
      return a.compareTo(b);
    },
    function hashCode(o)   { return o.hashCode(); }
  ]
});


// AN Object is a Javascript Object which is neither an FObject nor an Array.
foam.LIB({
  name: 'foam.Object',
  methods: [
    function forEach(obj, f) {
      for ( var key in obj ) {
        if ( obj.hasOwnProperty(key) ) f(obj[key], key);
      }
    },
    function is(a, b) { return a === b; },
    function isInstance(o) {
      return typeof o === 'object' && ! Array.isArray(o) &&
          ! foam.lang.FObject.isInstance(o) && ! foam.Null.isInstance(o);
    },
    function shallowClone(o) {
      const newObj = {};

      for ( var key in o ) {
        if ( o.hasOwnProperty(key) ) {
          newObj[key] = o[key];
        }
      }

      return newObj;
    },
    function clone(o) {
      const newObj = {};

      for ( var key in o ) {
        if ( o.hasOwnProperty(key) ) {
          newObj[key] = foam.util.clone(o[key]);
        }
      }

      return newObj;
    },
    function keys(o) { return Object.keys(o); },
    function equals(a, b) {
      if ( foam.Object.is(a, b) ) return true;
      if ( ! foam.Object.isInstance(a)
        || ! foam.Object.isInstance(b) ) return false;
      if ( this.keys(a).length !== this.keys(b).length ) return false;

      for ( var key in a ) {
        if ( ! a.hasOwnProperty(key)
          || ! b.hasOwnProperty(key)
          || ! foam.util.equals(a[key], b[key])
        ) {
          return false;
        }
      }
      return true;
    },
    function compare(a, b) {
      if ( ! foam.Object.isInstance(b) ) return 1;
      return foam.Number.compare(a.$UID, b ? b.$UID : -1);
    },
    function hashCode(o) {
      var hash = 19;
      for ( var key in o ) {
        if ( ! o.hasOwnProperty(key) ) continue;
        hash = ((hash << 5) - hash) + foam.util.hashCode(o[key]);
      }
      return hash;
    },
    function freeze(o) {
      // Force $UID creation before freezing because it can't
      // be added to the object after it's frozen.
      o.$UID__ = foam.next$UID();
      Object.freeze(o);
    }
  ]
});


foam.LIB({
  name: 'foam.Date',

  constants: {
    MIN_DATE: new Date(-8640000000000000),
    MAX_DATE: new Date(8640000000000000)
  },

  methods: [
    function isInstance(o) { return o instanceof Date; },
    function is(a, b) { return a === b; },
    function clone(o) { return new Date(o); },
    function getTime(d) {
      // if d is null we should return null instead of 0
      // since 0 is also the value returned when d == 1970/01/01
      return d && d.getTime ? d.getTime() : d;
    },
    function equals(a, b) { return this.getTime(a) === this.getTime(b); },
    function compare(a, b) {
      if ( ! foam.Date.isInstance(b) ) return 1;
      return foam.Number.compare(this.getTime(a), this.getTime(b));
    },
    // Hash n & n: Truncate to 32 bits.
    function hashCode(d) { var n = d.getTime(); return n & n; },
    function relativeDateString(date, opt_smallestUnit, opt_utc) {
      /* "3 hours ago", "in 2 days", "now", or a short date from 7 days on,
         in the app's language (Intl.RelativeTimeFormat). */
      var D = foam.Date;
      if ( ! date || ! date.getTime || isNaN(date.getTime()) ) return '';
      var locale = D.relativeLocale_();
      var diff   = date.getTime() - Date.now(); // negative: in the past
      var abs    = Math.abs(diff);
      var sign   = diff < 0 ? -1 : 1;

      // smallestUnit: DAY and WEEK count calendar days and weeks ("yesterday",
      // "last week"); HOUR only hides minutes and "now". Other units: no setting.
      // TimeUnit loads after this file, so look it up here.
      var TU = foam.time && foam.time.TimeUnit;
      if ( TU && opt_smallestUnit ) {
        // opt_utc: count UTC days, for a DateTimeUTC value shown in UTC.
        if ( opt_smallestUnit === TU.DAY )  return D.calendarRelative_(date, 'day', locale, opt_utc);
        if ( opt_smallestUnit === TU.WEEK ) return D.calendarRelative_(date, 'week', locale, opt_utc);
        if ( opt_smallestUnit === TU.HOUR && abs < 3600000 ) return D.relativeFormat_(locale, 'auto').format(0, 'hour');
      }

      // Up to 5 minutes ahead also reads "now": a client clock a little
      // behind the server's should not show a fresh save as "in 3 minutes".
      if ( diff > -60000 && diff < 300000 ) return D.relativeFormat_(locale, 'auto').format(0, 'second');

      var always = D.relativeFormat_(locale, 'always');
      if ( abs < 3600000 )   return always.format(sign * Math.trunc(abs / 60000),    'minute');
      if ( abs < 86400000 )  return always.format(sign * Math.trunc(abs / 3600000),  'hour');
      if ( abs < 604800000 ) return always.format(sign * Math.trunc(abs / 86400000), 'day');
      return D.absoluteDate_(date, locale, opt_utc);
    },
    function relativeLocale_() {
      // The app's language first, so the text matches the app's labels. A
      // malformed saved value ('en_US') would make Intl throw on every date:
      // use the browser's language then.
      var l = foam.locale;
      if ( l ) {
        try { Intl.getCanonicalLocales(l); return l; } catch (x) {}
      }
      return foam.util.getClientLocale();
    },
    function relativeFormat_(locale, numeric) {
      // Making a formatter is slow and a table draws many cells: keep one
      // per language and numeric style.
      var cache = foam.Date.relativeFormats_ || ( foam.Date.relativeFormats_ = {} );
      var key   = locale + '|' + numeric;
      return cache[key] || ( cache[key] = new Intl.RelativeTimeFormat(locale, { numeric: numeric }) );
    },
    function calendarRelative_(date, unit, locale, utc) {
      // Counts calendar days or weeks between now and date, so 8pm
      // yesterday is "yesterday" at 9am. Local days, or UTC days when utc.
      // A year or more is a date.
      var D     = foam.Date;
      var now   = new Date(Date.now());
      var then  = new Date(date.getTime());
      var day   = d => utc ? d.getUTCDay() : d.getDay();
      var back  = (d, n) => utc ? d.setUTCDate(d.getUTCDate() - n) : d.setDate(d.getDate() - n);
      [ now, then ].forEach(d => utc ? d.setUTCHours(0, 0, 0, 0) : d.setHours(0, 0, 0, 0));
      // Math.round: a day across a daylight-saving change is 23 or 25 hours.
      var days = Math.round((then - now) / 86400000);
      if ( Math.abs(days) >= 365 ) return D.absoluteDate_(date, locale, utc);
      var auto = D.relativeFormat_(locale, 'auto');
      if ( unit === 'day' ) return auto.format(days, 'day');

      // Move both days back to the first day of their week.
      var first = D.weekStart_(locale) % 7; // Intl 1 (Mon) .. 7 (Sun); getDay 0 is Sunday
      back(now,  ( day(now)  - first + 7 ) % 7);
      back(then, ( day(then) - first + 7 ) % 7);
      return auto.format(Math.round((then - now) / 604800000), 'week');
    },
    function weekStart_(locale) {
      // The language's first day of the week, 1 (Monday) to 7 (Sunday).
      // Intl.Locale has getWeekInfo() in new browsers and weekInfo in older
      // ones; Monday when neither exists.
      try {
        var l = new Intl.Locale(Array.isArray(locale) ? locale[0] : locale);
        var w = l.getWeekInfo ? l.getWeekInfo() : l.weekInfo;
        if ( w && w.firstDay ) return w.firstDay;
      } catch (x) {}
      return 1;
    },
    function absoluteDate_(date, locale, utc) {
      // "Oct 30"; the year too when it is not this year's. In UTC when utc,
      // so a DateTimeUTC value names the same day as its tooltip.
      var opts = { month: 'short', day: 'numeric' };
      var year = d => utc ? d.getUTCFullYear() : d.getFullYear();
      if ( utc ) opts.timeZone = 'UTC';
      if ( year(date) !== year(new Date(Date.now())) ) opts.year = 'numeric';
      return date.toLocaleDateString(locale, opts);
    },
    /** formats a date as MMM dd, YYYY
     *  Use the timeFirst parameter to include a time string.
     *  If the parameter is not provided, no time informationwill be encoded in the final format.
     *  When provided and true, time is prefixed, else postfixed.
     **/
    function formatDate(date, timeFirst) {
      if ( date === undefined ) return '';
      if ( typeof date === 'number' ) date = new Date(date);
      if ( ! ( date instanceof Date ) ) return '';

      var formattedDate = date.toLocaleDateString(foam.util.getClientLocale(), { year: 'numeric', month: 'short', day: '2-digit' });
      if ( arguments.length == 1 ) return formattedDate;

      var formattedTime = date.toLocaleTimeString(foam.util.getClientLocale(), { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
      return ( timeFirst ? formattedTime + ' ' : '' )
            + formattedDate
            + ( ! timeFirst ? ' ' + formattedTime : '' );
    },
    /* Date pickers expect values to be set as as YYYY-MM-DDThh:mm
    * Easiest way to do this without parsing it ourselves is to call toISOString but that method returns UTC timezone which
    * and the input field is agnostic of timezones so this causes the incorrect time to be set
    * getTimezoneOffset(): returns the offset in mins of a given date from UTC
    * getTime(): returns millis since epoch of given date
    * subtracting these two values gives us millis since epoch in UTC
    * This can be parsed into a date and then converted to required string format
    */
    function toInputCompatibleDateTimeString(date) {
      if ( ! ( date instanceof Date ) ) return null;
      let offsetInMillis = date.getTimezoneOffset() * 60 * 1000;
      let newValue = date.valueOf() - offsetInMillis;
      date = new Date(newValue)
      return date.toISOString().substring(0,16);
    },
    function toInputCompatibleDateString(date) {
      return foam.Date.toInputCompatibleDateTimeString(date).substring(0, 10);
    }
  ]
});


/**
  Return the flyweight 'type object' for the provided object.
  Any value is a valid argument, including null and undefined.
*/
foam.typeOf = (function() {
  var tNumber    = foam.Number;
  var tString    = foam.String;
  var tUndefined = foam.Undefined;
  var tNull      = foam.Null;
  var tBoolean   = foam.Boolean;
  var tArray     = foam.Array;
  var tDate      = foam.Date;
  var tFObject   = foam.lang.FObject;
  var tFunction  = foam.Function;
  var tObject    = foam.Object;
  var tRegExp    = foam.RegExp;

  return function typeOf(o) {
    if ( tNumber.isInstance(o) )    return tNumber;
    if ( tString.isInstance(o) )    return tString;
    if ( tUndefined.isInstance(o) ) return tUndefined;
    if ( tNull.isInstance(o) )      return tNull;
    if ( tBoolean.isInstance(o) )   return tBoolean;
    if ( tArray.isInstance(o) )     return tArray;
    if ( tDate.isInstance(o) )      return tDate;
    if ( tFunction.isInstance(o) )  return tFunction;
    if ( tFObject.isInstance(o) )   return tFObject;
    if ( tRegExp.isInstance(o) )    return tRegExp;
    return tObject;
  };
})();

/**
  Defining an ordinal property to establish a precedence
  in which items should be compared in. Items are arranged
  by complexity of the type.
*/

foam.lang.FObject.ordinal = 0;
foam.Date.ordinal         = 1;
foam.RegExp.ordinal       = 2;
foam.Object.ordinal       = 3;
foam.Function.ordinal     = 4;
foam.Array.ordinal        = 5;
foam.String.ordinal       = 6;
foam.Number.ordinal       = 7;
foam.Boolean.ordinal      = 8;
foam.Null.ordinal         = 9;
foam.Undefined.ordinal    = 10;

foam.LIB({
  name: 'foam',

  methods: [
    function mmethod(map, opt_defaultMethod) {
      var uid = '__mmethod__' + foam.next$UID() + '__';

      var first = true;

      var name;
      for ( var key in map ) {
        name = map[key].name;
        break;
      }

      var f = function(arg1) {
        if ( first ) {
          for ( var key in map ) {
            var type = key === 'FObject' ?
              foam.lang.FObject :
              foam[key] || foam.lookup(key);

            type[uid] = map[key];
          }
          first = false;
        }

        var type = arg1 && arg1.cls_ && arg1.cls_[uid] ?
          arg1.cls_ :
          foam.typeOf(arg1) ;

        if ( ! opt_defaultMethod ) {
          foam.assert(type, 'Unknown type: ', arg1,
            'and no default method provided');
          foam.assert(
            type[uid],
            'Missing ' + name + ' multi-method for type ', arg1, ' map: ', map,
            'and no default method provided');
        }

        return ( type[uid] || opt_defaultMethod ).apply(this, arguments);
      };
      // The native toString on the function that's returned will never work on
      // its own because the args and vars declared above it won't exist so
      // toString is overwritten to output a call to foam.mmethod with the
      // original args.
      f.toString = function() {
        var mapString = '{';
        var first = true;
        for ( var key in map ) {
          if ( ! first ) mapString += ',';
          mapString += `"${key}":${map[key].toString()}`;
          first = false;
        }
        mapString += '}';

        var defaultMethodStr = opt_defaultMethod ?
          opt_defaultMethod.toString() : 'null';

        return `foam.mmethod(${mapString}, ${defaultMethodStr})`;
      };
      f.map = map;
      f.defaultMethod = opt_defaultMethod;
      f.args = [];
      return f;
    }
  ]
});


(function() {
  var typeOf = foam.typeOf;

  foam.LIB({
    name: 'foam.util',

    methods: [
      function clone(o)      { return typeOf(o).clone(o); },
      function equals(a, b)  {
        var typeA = typeOf(a);
        var typeB = typeOf(b);
        return typeA === typeB && typeA.equals(a, b);
      },
      function is(a, b) {
        var aType = typeOf(a);
        var bType = typeOf(b);
        return aType === bType && aType.is(a, b);
      },
      function compare(a, b) {
        // To ensure that symmetry is present when comparing,
        // we will always use the comparator of higher precedence.
        var aType = typeOf(a);
        var bType = typeOf(b);
        return aType.ordinal > bType.ordinal ? 1 :
          aType.ordinal < bType.ordinal ? -1 : aType.compare(a, b);
      },
      function hashCode(o)   { return typeOf(o).hashCode(o); },
      function diff(a, b)    {
        var t = typeOf(a);
        return t.diff ? t.diff(a, b) : undefined;
      },
      function getClientLocale() {
        if ( typeof Intl !== 'undefined' && Intl.DateTimeFormat ) {
          var locale = Intl.DateTimeFormat().resolvedOptions().locale;
          if ( locale ) return locale;
        }

        if ( typeof navigator !== 'undefined' ) {
          if ( navigator.languages && navigator.languages.length ) {
            return navigator.languages;
          }
          if ( navigator.language ) return navigator.language;
        }

        return foam.locale || 'en';
      },
      function flagFilter(flags) {
        return function(a) {
          if ( ! flags ) return true;
          if ( ! a.flags || ! a.flags.length ) return true;
          for ( var i = 0, f; f = flags[i]; i++ ) {
            if ( a.flags.indexOf(f) != -1 ) return true;
          }
          return false;
        }
      },
      function isPrimitive(value) {
        return typeof value === 'string' ||
          typeof value === 'number' ||
          typeof value === 'boolean' ||
          foam.Date.isInstance(value);
      }
    ]
  });
})();


foam.LIB({
  name: 'foam.package',
  methods: [
    /**
     * Registers the given class in the global namespace.
     * If the given class has an id of 'some.package.MyClass'
     * then the class object will be made available globally at
     * globalThis.some.package.MyClass.
     */
    function registerClass(cls) {
      foam.assert(typeof cls === 'object',
        'cls must be an object');
      foam.assert(typeof cls.name === 'string' && cls.name !== '',
        'cls must have a non-empty string name');

      var pkg = foam.package.ensurePackage(globalThis, cls.package);
      pkg[cls.name] = cls;
    },

    /**
     * Register a class lazily in the global namespace.
     * The class is not created until accessed the first time.
     * The provided factory function creates the class.
     */
    function registerClassFactory(m, thunk) {
      var value;

      Object.defineProperty(
        foam.package.ensurePackage(globalThis, m.package),
        m.name, {
          configurable: true,
          get: function() {
            if ( value ) return value;

            value = thunk();
            if ( value ) thunk = undefined;

            return value;
          }
        }
      );
    },

    /**
     * Walk a dot separated path starting at root, creating empty
     * objects if necessary.
     *
     * ensurePackage(globalThis, 'some.dot.separated.path');
     * will ensure that globalThis.some.dot.separated.path exists with
     * each part being a JS object.
     *
     * Returns root if path is null or undefined.
     */
    function ensurePackage(root, path) {
      if ( ! path ) return root;

      foam.assert(typeof path === 'string',
          'Cannot make a package path of a non-string');

      return foam.util.path(root, path, true);
    }
  ]
});


foam.LIB({
  name: 'foam.uuid',
  methods: [
    function randomGUID() {
      if ( crypto.randomUUID ) return crypto.randomUUID();
      // cypto.randomUUID only available under https
      // provide a fallback for non-https development
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        var r = Math.random() * 16 | 0;
        var v = c === 'x' ? r : ( r & 0x3 | 0x8 );
        return v.toString(16);
      });
    }
  ]
});


foam.LIB({
  name: 'foam.compare',
  methods: [
    function toCompare(c) {
      return foam.Array.isInstance(c)    ? foam.compare.compound(c) :
             foam.Function.isInstance(c) ? { compare: c} :
             c ;
    },

    // Gets replaced in mlang.js
    function compound(args) {
      /* Create a compound comparator from an array of comparators. */
      var cs = args.map(foam.compare.toCompare);
      if ( cs.lengh === 1 ) return cs[0];

      var f = {
        compare: function(o1, o2) {
          for ( var i = 0 ; i < cs.length ; i++ ) {
            var r = cs[i].compare(o1, o2);
            if ( r != 0 ) return r;
          }
          return 0;
        }
      };

      return f;
    }
  ]
});


foam.LIB({
  name: 'foam.CSS',
  methods: [
    function getTokenValue([tokenName, cls, _, tokenAxiom], ctx) {
      let result = tokenAxiom;
      if ( ! result ) return `/* failed token replacement ${tokenName}, ${cls}*/`
      if ( result.variantKey && ctx.theme?.activeVariants?.[result.variantKey] ) {
        // If the token is in a variant group, check if the variant is active
        // and return the value for that variant is available.
        result = result.variants?.[ctx.theme.activeVariants[result.variantKey]] || result;
      }
      if ( foam.Function.isInstance(result.value) ) {
        const expr = foam.css.TokenUtilsBuilder.create();
        // Fake an fobject to get token value in current ctx from mlang
        var ret = result.value(expr).f({cls_: cls, __subContext__: ctx});
        if ( ret )
          ret = foam.CSS.returnTokenValue(ret, cls, ctx);
        return ret || result.fallback || `/* failed mlang token replacement ${tokenName}, ${cls}*/`
      }
      if ( result.value?.startsWith('$') ) {
        var ret = foam.CSS.returnTokenValue(result.value, cls, ctx);
        return ret || result.fallback || `/* failed token replacement ${tokenName}, ${cls}*/`;
      }
      return result.value ||
        result.fallback;
    },
    function findTokenAxiom(tokenName, cls, ctx) {
      var result = cls && cls[foam.String.constantize(tokenName)];
      if ( ! result ) {
        // Try to find in global tokens
        // Do we need to do this every time?
        var defaultsCls = ctx.lookup('foam.u2.CSSTokens');
        result = defaultsCls[foam.String.constantize(tokenName)];
      }
      return result;
    },
    function returnTokenAndClass(tokenString, cls, ctx) {
      tokenString = tokenString.substring(1);
      if ( tokenString.indexOf('.') != -1 ) {
        fullString = tokenString;
        tokenName = tokenString.substring(tokenString.lastIndexOf('.')+1);
        cls = foam.maybeLookup(tokenString.substring(0,tokenString.lastIndexOf('.'))) || '';
      } else {
        tokenName = tokenString;
        cls = foam.String.isInstance(cls) ? ( foam.maybeLookup(cls) || '' ) : cls;
        fullString = cls?.id + '.' + tokenName;
      }
      let axiom = foam.CSS.findTokenAxiom(tokenName, cls, ctx);
      return [ tokenName, cls, fullString, axiom ]
    },
    function returnTokenValue(token, cls, ctx) {
      // Safe method to always call the right getTokenValue() depending on ctx
      if ( ! token.startsWith('$') ) return token;
      let tokenFinder = ctx?.cssTokenOverrideService?.getTokenValue || foam.CSS.getTokenValue;
      return tokenFinder(foam.CSS.returnTokenAndClass(token, cls, ctx), ctx);
    },
    function replaceTokens(text, cls, ctx, opt_tokenPattern) {
      // One match per $token. A name is letters, digits, '_' and '-', may contain
      // '$' (ColorToken derived forms such as $primary400$hover) and '.' between
      // segments for class-scoped tokens ($foam.u2.Tabs.tabDividerColor).
      // Whatever follows the name stays in place, so a second token in a
      // shorthand ("padding: $a $b"), " !important" and calc()'s " * 2)" survive.
      const tokenPattern = opt_tokenPattern || /\$[\w$-]+(?:\.[\w$-]+)*/g;
      return text.replace(tokenPattern, function(match) {
        return `/*${match}*/ ${foam.CSS.returnTokenValue(match, cls, ctx)}`;
      });
    }
  ]
});
