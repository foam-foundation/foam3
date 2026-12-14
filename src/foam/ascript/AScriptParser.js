/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/**
  PROTOTYPE - reconciled against the real foam.parse.SimpleQueryParser.

  AScript: Excel-style value expressions, layered onto SimpleQueryParser through
  its two extension points: extensionGrammar_ (adds symbols) and addExtActions
  (adds actions). Shares the parent's literals, `or` predicate tree, and adds
  only the value layer + funcall. Predicate-only screens pay nothing.

  REQUIRES a one-line parent fix: grammar_ computes `ext` but never merges it.
  Add `...ext` (or Object.assign) into the `grammar` object, or none of the
  symbols below are registered.

  Decisions folded in:
    - `&`, `+`, CONCAT() all build ADD (Add concats strings). No Concat mlang.
    - No `.len`: field access is pure dotted property nav; LEN is a function.
      Function names use a dot-free `ident`, so they can't collide with paths.
    - String literals are QUOTED only ("abc"); bare names are field refs.
    - +,-,*,/,& are left-associative via a flat rep0 tail + left-fold; only `^`
      stays right-associative (via opt). Nodes remain binary either way.
*/

foam.CLASS({
  package: 'foam.ascript',
  name: 'AScriptParser',
  extends: 'foam.parse.SimpleQueryParser',

  documentation: 'Excel-style value expressions sharing SimpleQueryParser literals and predicates.',

  requires: [
    'foam.ascript.FnExpr',
    'foam.parse.Alternate',
    'foam.parse.Literal',
    'foam.mlang.predicate.NamedProperty'
  ],

  static: [
    function PARSE(of, s) {
      let p    = foam.ascript.AScriptParser.create({of: of});
      let expr = p.parseExpression(s);

      return expr;
    }
  ],

  constants: [
    {
      name: 'FUNCTIONS',
      factory: function() {
        const m = foam.mlang.Expressions.create();

        return {
          /*
          // TODO: remove STRING_LENGTH, duplicated in ALang
          LEN:     {
            minArgs: 1, maxArgs: 1,
            documentation: 'The number of characters in a piece of text. Ex. LEN(name)',
            build: function(a) { return m.STRING_LENGTH(a[0]); } },
            */
          MIN:     { minArgs: 1,
            documentation: 'The smallest of the supplied numbers. Ex. MIN(balance, 0)',
            build: function(a) { return m.MIN_FUNC.apply(m, a); } },
          MAX:     { minArgs: 1,
            documentation: 'The largest of the supplied numbers. Ex. MAX(balance, 0)',
            build: function(a) { return m.MAX_FUNC.apply(m, a); } },
          SUM:     { minArgs: 1,
            documentation: 'Add the supplied numbers together. Ex. SUM(fee, tax, shipping)',
            build: function(a) { return m.ADD.apply(m, a); } },
          CONCAT:  { minArgs: 1,
            documentation: 'Join the supplied values into one piece of text. Ex. CONCAT(firstName, " ", lastName)',
            build: function(a) { return m.CONCAT.apply(m, a); } },       // Add concats
          YEARS:   { minArgs: 1, maxArgs: 1,
            documentation: 'The number of whole years from the given date until now (an age or elapsed duration, not the calendar year — use YEAR for that). Ex. YEARS(born)',
            build: function(a) { return m.YEARS(a[0]); } },
          MONTHS:  { minArgs: 1, maxArgs: 1,
            documentation: 'The number of whole months elapsed from the given date until now (a duration, not the calendar month — use MONTH for that). Ex. MONTHS(startDate)',
            build: function(a) { return m.MONTHS(a[0]); } },
          DAYS:    { minArgs: 1, maxArgs: 1,
            documentation: 'The number of whole days elapsed from the given date until now (a duration). Ex. DAYS(startDate)',
            build: function(a) { return m.DAYS(a[0]); } },
          HOURS:   { minArgs: 1, maxArgs: 1,
            documentation: 'The number of whole hours elapsed from the given date/time until now (a duration). Ex. HOURS(lastSeen)',
            build: function(a) { return m.HOURS(a[0]); } },
          MINUTES: { minArgs: 1, maxArgs: 1,
            documentation: 'The number of whole minutes elapsed from the given date/time until now (a duration). Ex. MINUTES(lastSeen)',
            build: function(a) { return m.MINUTES(a[0]); } },
          NOW:     { minArgs: 0, maxArgs: 0,
            documentation: 'The current date and time. Ex. DAYS(NOW)',
            build: function( ) { return m.NOW(); } },

          // Individual date/time components are available in ALang
          HHMM: {
            minArgs: 1, maxArgs: 1,
            documentation: 'The time as text "HH:MM", e.g. "14:30". Ex. HHMM(createdAt)',
            build: function(a) { return foam.mlang.expr.DateToHHMMExpr.create({delegate: a[0]}); }
          },
          HHMMSS: {
            minArgs: 1, maxArgs: 1,
            documentation: 'The time as text "HH:MM:SS", e.g. "14:30:45". Ex. HHMMSS(createdAt)',
            build: function(a) { return foam.mlang.expr.DateToHHMMSSExpr.create({delegate: a[0]}); }
          },
          YYYYMMDD: {
            minArgs: 1, maxArgs: 1,
            documentation: 'The date as text "YYYY/MM/DD", e.g. "2024/03/15". Groups by day. Ex. YYYYMMDD(createdAt)',
            build: function(a) { return foam.mlang.expr.DateToYYYYMMDDExpr.create({delegate: a[0]}); }
          },
          YYYYMM: {
            minArgs: 1, maxArgs: 1,
            documentation: 'The year and month as text "YYYY/MM", e.g. "2024/03". Groups by month. Ex. YYYYMM(createdAt)',
            build: function(a) { return foam.mlang.expr.DateToYYYYMMExpr.create({delegate: a[0]}); }
          },
          YYYYWWW: {
            minArgs: 1, maxArgs: 1,
            documentation: 'The ISO week as text "YYYY-WWW", e.g. "2024-W03". Groups by week. Ex. YYYYWWW(createdAt)',
            build: function(a) { return foam.mlang.expr.DateToWeekExpr.create({delegate: a[0]}); }
          },
          YYYYQQ: {
            minArgs: 1, maxArgs: 1,
            documentation: 'The quarter as text "YYYY-QQ", e.g. "2024-Q1". Groups by quarter. Ex. YYYYQQ(createdAt)',
            build: function(a) { return foam.mlang.expr.DateToQuarterExpr.create({delegate: a[0]}); }
          },
          YYYYDDD: {
            minArgs: 1, maxArgs: 1,
            documentation: 'The day of the year as text "YYYY-DDD", e.g. "2024-075". Ex. YYYYDDD(createdAt)',
            build: function(a) { return foam.mlang.expr.DateToDayOfYearExpr.create({delegate: a[0]}); }
          }
        }
      }
    }
  ],

  properties: [
    {
      name: 'extensionGrammar_',
      // NOTE: parameter names must match Parsers members (withArgs injects by name).
      value: function(alt, seq, seq0, seq1, rep, rep0, opt, lit, litIC, str, substring, sug, sym, range) {
        const self = this;
        const m    = foam.mlang.Expressions.create();

        // leading-ws helpers so `a + b` parses (each token consumes leading ws;
        // the next token's leading ws swallows trailing space)
        function lead(p)         { return seq1(1, sym('ws'), p); }
        function binop(ch, val)  { return seq1(1, sym('ws'), lit(ch, val)); }
        function keyword(s, l)   { return sug(litIC(s), {text: s, label: l, category: 'function'}); }
        var comma = seq1(1, sym('ws'), ',');
        // Two-character operators first, or '>' would take the front of '>='.
        var compareOp = alt(binop('>=', 'GTE'), binop('<=', 'LTE'), binop('<>', 'NEQ'),
                            binop('!=', 'NEQ'), binop('=', 'EQ'),
                            binop('>',  'GT'),  binop('<',  'LT'));

        // property-name literals (+ constants) as VALUE operands, longest-first:
        // alt() takes the first alternative that matches, so with localDate
        // ahead of localDateUTC a formula naming the latter parses only its
        // prefix and then fails on the leftover UTC.
        var fields = [];
        this.of.getAxiomsByClass(foam.lang.Property).
          slice().
          sort((a, b) => b.name.length - a.name.length || foam.util.compare(a.name, b.name)).
          forEach(function(p) {
            // indexOf returns -1 when absent and 0 at the start, so a bare truthy
            // test keeps the reaction properties and drops everything else.
            if ( p.name.startsWith('reaction') ) return;
            fields.push(sug(litIC(p.name, p), {text: p.name, label: p.label, category: 'property'}));
          });
        this.of.getAxiomsByClass(foam.lang.Constant).forEach(function(c) {
          fields.push(sug(litIC(c.name, c.value), {text: c.name, category: 'constant'}));
        });

        return {
          // second entry point; predicate entry (START/'or') is inherited
          START: sym('EXPR'),

//          EXPR: sym('concat'),
          EXPR: sym('addsub'),

          // Excel precedence: concat < +/- < * / < unary neg < ^ < primary
          // Flat rep0 tail over the NEXT-higher rung + left-fold action =>
          // left-associative (10-2-3 == 5), nodes still binary.
          concat: seq(sym('addsub'), rep(seq(binop('&', 'ADD'), sym('addsub')))),

          addsub: seq(sym('muldiv'), rep(seq(alt(binop('+', 'ADD'), binop('-', 'SUB')), sym('muldiv')))),

          muldiv: seq(sym('unary'),  rep(seq(alt(binop('*', 'MUL'), binop('/', 'DIV')), sym('unary')))),

          unary: alt(sym('neg'), sym('power')),

          neg:   seq(seq1(1, sym('ws'), '-'), sym('unary')),              // -5^2 == -25

          power: seq(sym('primary'), opt(seq1(1, seq0(sym('ws'), '^'), sym('unary')))), // right-assoc

          primary: alt(
            sym('funcall'),                                   // before field: a property named like a function (text) still allows TEXT(...)
            sym('field'),                                     // bare names -> property refs
            sym('expr_paren'),
            lead(sym('quoted string')),                      // "quoted" only; lead() eats leading ws
            sym('floatValue'),                               // parent 'number' already eats its own ws
            sym('number'),                                   // parent 'number' already eats its own ws
            lead(litIC('true',  m.TRUE)),
            lead(litIC('false', m.FALSE)),
          ),

          expr_paren: seq1(3, sym('ws'), '(', sym('ws'), sym('EXPR'), sym('ws'), ')'),

          // dot-free identifier for function names
          ident: seq1(1, sym('ws'),
            substring(seq(alt(range('a','z'), range('A','Z'), '_'),
                    rep0(alt(range('a','z'), range('A','Z'), range('0','9'), '_'))))),

          // pure dotted property access; nothing reserved
          fieldname: this.Alternate.create({ args: fields }),
          field: seq(
            seq1(1, sym('ws'), sym('fieldname')),
            opt(sym('subField'))),

          subField: seq('.', sym('ident'), opt(sym('subField'))),

          // typed functions first, then the one generic rule for the other ~295
          funcall: alt(sym('fn_IF'), sym('ifs'), sym('switch'), sym('generic_funcall')),

          // IF cond delegates to the inherited predicate tree via `or`
          fn_IF: seq(
            sym('ws'),
            keyword('IF(', 'IF(predicate, true value, false value)'),
            sym('or'),   comma,
            sym('EXPR'), comma,
            sym('EXPR'), sym('ws'), ')'),

          ifs: seq1(2,
            sym('ws'),
            keyword('IFS(', 'IFS(predicate, value, ..., predicate, value)'),
            rep(sym('ifsClause'), ',', 1),
            sym('ws'),
            ')'),

          ifsClause: seq(sym('or'), comma, sym('EXPR')),

          switch: seq1(2,
            sym('ws'),
            keyword('SWITCH(', 'SWITCH(expression, key, value, ... key, value, [default])'),
            rep(sym('EXPR'), ',', 1),
            sym('ws'),
            ')'),

          generic_funcall: seq(sym('funcname'), opt(sym('args')), sym('ws'), ')'),

          funcname: seq1(1, sym('ws'), this.generateFuncNames(alt, sug, litIC)),

          args: rep(alt(sym('EXPR'), sym('or')), comma, 0),

          expr: alt(
            sym('paren'),
            sym('negate'),
            sym('fieldCompare'),
            sym('pathCompare'),
            sym('propPredicates'),
            sym('rangePropPredicates'),
            lead(litIC('true',  m.TRUE)),
            lead(litIC('false', m.FALSE))
          ),

          // A comparison between two properties. It has to come before
          // propPredicates: the inherited rules take a value on the right and
          // accept a bare word as one, so `a = b` there compares a against the
          // text "b" rather than against property b - and reports no error.
          //
          // Only matches when the right side is itself a property name, so
          // `status = ACTIVE` and `amount > 100` still take the inherited path.
          fieldCompare: seq(sym('field'), compareOp, sym('field')),

          // A path's steps have no type, so the value is taken as written: compare
          // a text field to a quoted text, since Java cannot compare text to a number.
          // Needs two or more steps: a bare property with a value stays on propPredicates,
          // which types the value (`day > 2024-01-01`, `status = ACTIVE`).
          pathCompare: seq(
            seq(seq1(1, sym('ws'), sym('fieldname')), sym('subField')),
            compareOp,
            alt(lead(sym('quoted string')), sym('floatValue')))
        };
      }
    }
  ],

  methods: [
    function generateFuncNames(alt, sug, literalIC) {
      let self = this;

      // Longest-first so a shorter name doesn't shadow a longer one that shares
      // its prefix: alt() returns the first match and literalIC('LOG') would match
      // the start of 'LOG10(' , consuming only 'LOG' and failing the funcall. Same
      // sort the property-name matcher already applies to `fields`.
      return alt.apply(alt, Object.keys(this.FUNCTIONS).sort((a, b) => b.length - a.length).map(key => {
        let f = self.FUNCTIONS[key];
        return sug(literalIC(key + '('), {text: key.toUpperCase() + '(', category: 'function', label: f.documentation});
      }));
    },

    function parseExpression(s) {
      var e = this.parseString(s, 'EXPR');
      return e && e.partialEval ? e.partialEval() : e;
    },

    function addExtActions(g) {
      var self = this;
      var m    = foam.mlang.Expressions.create();
      var NO_PARSE = foam.parse.ParserWithAction.NO_PARSE;

      // Left-fold a flat operator tail: v = [ first, [ [opName, rhs], ... ] ].
      // Box BOTH operands as Exprs: not every arithmetic mlang adapts a raw
      // literal arg to a Constant (Add/Subtract do, Multiply/Divide do not), so
      // a nested `x / 3` would serialize a bare `3` the server can't rehydrate
      // into an Expr[] (top-level partialEval would fix it, but a binary op
      // nested inside a function is never partialEval'd).
      function box(x) { return foam.mlang.ExprProperty.prototype.adaptValue(x); }
      function fold(v) {
        var acc = box(v[0]);
        v = v[1];
        for ( let i = 0 ; i < v.length ; i++ )
          acc = m[v[i][0]].call(m, acc, box(v[i][1]));
        return acc;
      }

      g.addActions({
        expr: function(v) {
          return v.partialEval ? v.partialEval() : v;
        },
//        concat: fold,
        addsub: fold,
        muldiv: fold,
        neg:    function(v) { return m.MUL(m.CONSTANT(-1), v[1]); },
        // TODO: convert to Mlang
        power:  function(v) {
          if ( v[1] == null ) return v[0];

          return foam.mlang.expr.POWER.create({num: v[0], power: v[1]});
        },

        field: function(v) { return v[1] ? m.DOT(v[0], v[1]) : v[0]; },

        // [ left, opName, right ] - both sides are already Exprs from `field`
        fieldCompare: function(v) { return m[v[1]].call(m, v[0], v[2]); },
        // [ [ first step, rest of the path ], opName, value ]
        pathCompare: function(v) { return m[v[1]].call(m, m.DOT(v[0][0], v[0][1]), m.CONSTANT(v[2])); },
        // a.b.c: each step reads the next name off what the step before returned
        subField: function(v) {
          var step = self.NamedProperty.create({propName: v[1]});
          return v[2] ? m.DOT(step, v[2]) : step;
        },

        fn_IF: function(v) { return m.COND(v[2], v[4], v[6]); },

        ifs: function(v) {
          return foam.mlang.expr.Ifs.create({clauses: v});
        },

        ifsClause: function(v) {
          return foam.mlang.expr.IfsClause.create({cond: v[0], expr: v[2]});
        },

        switch: function(v) {
          return foam.mlang.expr.Switch.create({expr: v[0], exprs: v.slice(1)});
        },

        // TODO: loop over FUNCTIONS and add each individually so that auto-complete works
        // [ name, ws, '(', args|undefined, ws, ')' ]
        generic_funcall: function(v) {
          var spec = self.FUNCTIONS[v[0].substring(0, v[0].length-1)];
          if ( ! spec ) return NO_PARSE;                     // unknown function
          var args = v[1] || [];
          if ( spec.minArgs != null && args.length < spec.minArgs ) return NO_PARSE;
          if ( spec.maxArgs != null && args.length > spec.maxArgs ) return NO_PARSE;
          return spec.build(args);
        }
      });
    }
  ]
});
