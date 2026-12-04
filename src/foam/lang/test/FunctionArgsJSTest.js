/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.lang.test',
  name: 'FunctionArgsJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `Tests for foam.Function.argsStr, foam.Function.argNames, and
    foam.Function.breakdown across arrow, async arrow, and regular functions —
    including arrow functions whose bodies contain the word "function".`,

  methods: [
    {
      name: 'runTest',
      code: function(x) {
        // The build passes this file through uglify, which drops a live function's comments
        // and the spaces between its arguments; a string source is left as written.
        var strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*,\s*/g, ',').trim();

        function check(label, fn, expectedArgsStr, expectedArgNames) {
          var actualStr;
          try {
            actualStr = foam.Function.argsStr(fn);
          } catch (e) {
            x.test(false, label + ' (argsStr threw: ' + e.message + ')');
            return;
          }
          if ( expectedArgsStr !== null ) {
            x.test(
              typeof fn === 'string' ?
                actualStr === expectedArgsStr :
                strip(actualStr) === strip(expectedArgsStr),
              label + ' argsStr: expected ' + JSON.stringify(expectedArgsStr) +
                ', got ' + JSON.stringify(actualStr));
          }

          var actualNames;
          try {
            actualNames = foam.Function.argNames(fn);
          } catch (e) {
            x.test(false, label + ' (argNames threw: ' + e.message + ')');
            return;
          }
          x.test(
            JSON.stringify(actualNames) === JSON.stringify(expectedArgNames),
            label + ' argNames: expected ' + JSON.stringify(expectedArgNames) +
              ', got ' + JSON.stringify(actualNames));
        }

        // --- Arrow functions whose body contains "function" ---
        check(
          'arrow with nested function declaration',
          (a, b) => { function inner(z) { return z; } return inner(a) + b; },
          'a, b',
          ['a', 'b']);

        check(
          'arrow with nested function expression',
          (a, b) => { var f = function(z) { return z; }; return f(a) + b; },
          'a, b',
          ['a', 'b']);

        check(
          'arrow with // function comment',
          (a, b) => {
            // function in line comment
            return a + b;
          },
          'a, b',
          ['a', 'b']);

        check(
          'arrow with /* function */ block comment',
          (a, b) => { /* function */ return a + b; },
          'a, b',
          ['a', 'b']);

        check(
          'arrow with "function" string literal',
          (a, b) => typeof a === 'function' ? a(b) : b,
          'a, b',
          ['a', 'b']);

        check(
          'zero-arg arrow with nested function',
          () => { function inner() {} },
          '',
          []);

        check(
          'single-arg arrow with nested function',
          x => { function inner() {} return x; },
          'x',
          ['x']);

        check(
          'single-arg arrow with "function" string',
          x => 'function',
          'x',
          ['x']);

        check(
          'single-arg arrow whose param starts with function',
          functionArg => functionArg,
          'functionArg',
          ['functionArg']);

        check(
          'single-arg arrow whose param is function$',
          function$ => function$,
          'function$',
          ['function$']);

        // --- Basic arrow functions ---
        check('zero-arg arrow', () => {}, '', []);
        check('single-arg arrow', x => x, 'x', ['x']);
        check('multi-arg arrow', (a, b) => a + b, 'a, b', ['a', 'b']);
        check('nested arrow', (a, b) => c => a + b + c, 'a, b', ['a', 'b']);
        check('rest-param arrow', (...rest) => rest, '...rest', ['...rest']);
        check('block-comment arrow', (/* int */ a, b) => a + b, '/* int */ a, b', ['a', 'b']);
        check('block-comment arrow (string)', '(/* int */ a, b) => a + b', '/* int */ a, b', ['a', 'b']);
        check('sync arrow with param named async', async => async, 'async', ['async']);
        check('arrow with $ path arg', (foo$bar, baz) => foo$bar + baz, 'foo$bar, baz', ['foo$bar', 'baz']);

        // --- Async arrow functions ---
        check('async zero-arg arrow', async () => {}, '', []);
        check('async zero-arg arrow no space', async() => {}, '', []);
        check('async single-arg arrow', async x => x, 'x', ['x']);
        check('async single-arg parenthesized arrow', async (a) => a, 'a', ['a']);
        check('async multi-arg arrow', async (a, b) => a + b, 'a, b', ['a', 'b']);
        check(
          'async multi-arg arrow with nested function',
          async (a, b) => { function inner() {} return a + b; },
          'a, b',
          ['a', 'b']);
        check(
          'async single-arg arrow with nested function',
          async x => { function inner() {} return x; },
          'x',
          ['x']);
        check(
          'async arrow with extra spaces (string)',
          'async   (a, b) => a + b',
          'a, b',
          ['a', 'b']);
        check(
          'async single-arg arrow with extra spaces (string)',
          'async   x   => x',
          'x',
          ['x']);

        // --- Regular functions ---
        check('anonymous function zero args', function() {}, '', []);
        check('anonymous function', function(a, b) { return a + b; }, 'a, b', ['a', 'b']);
        check('named function', function named(a, b) { return a + b; }, 'a, b', ['a', 'b']);
        check('async anonymous function', async function(a, b) { return a + b; }, 'a, b', ['a', 'b']);
        check('async named function', async function named(a, b) { return a + b; }, 'a, b', ['a', 'b']);
        check(
          'async function with extra spaces (string)',
          'async   function   named  (a, b) {}',
          'a, b',
          ['a', 'b']);
        check('generator function', function* gen(a, b) { yield a + b; }, 'a, b', ['a', 'b']);
        check('async generator function', async function*(a, b) { yield a + b; }, 'a, b', ['a', 'b']);
        check(
          'multiline args regular function',
          function(
            a,
            b
          ) { return a + b; },
          null,
          ['a', 'b']);
        check(
          'multiline function keyword and name (string)',
          'function\nnamed(a, b) {}',
          'a, b',
          ['a', 'b']);
        check(
          'block comments in regular function args',
          function(/* int */ a, /* String */ b) { return a + b; },
          '/* int */ a, /* String */ b',
          ['a', 'b']);
        check(
          'block comments in regular function args (string)',
          'function(/* int */ a, /* String */ b) { return a + b; }',
          '/* int */ a, /* String */ b',
          ['a', 'b']);
        check(
          'leading whitespace regular function (string)',
          '  function(a, b) {}',
          'a, b',
          ['a', 'b']);
        check(
          'leading whitespace arrow function (string)',
          '  (a, b) => a + b',
          'a, b',
          ['a', 'b']);

        // --- Integration with foam.Function.withArgs ---
        var withArgsResult = foam.Function.withArgs(
          (a, b) => { function helper(v) { return v * 2; } return helper(a) + b; },
          { a: 3, b: 4 });
        x.test(
          withArgsResult === 10,
          'withArgs works with arrow function containing nested function, got: ' + withArgsResult);

        // --- Unparseable input still throws TypeError ---
        var threw = false;
        try {
          foam.Function.argsStr('not a function');
        } catch (e) {
          threw = e instanceof TypeError;
        }
        x.test(threw, 'argsStr throws TypeError on unparseable input');

        // --- Non-regression check on foam.Function.breakdown ---
        var bdArrow = foam.Function.breakdown((a, b) => { function inner() {} return a + b; });
        x.test(
          bdArrow && JSON.stringify(bdArrow.args) === JSON.stringify(['a', 'b']),
          'breakdown parses parenthesized arrow with nested function');

        var bdReg = foam.Function.breakdown(async function named(a, b) { return a + b; });
        x.test(
          bdReg && bdReg.async === true && bdReg.name === 'named' &&
            JSON.stringify(bdReg.args) === JSON.stringify(['a', 'b']),
          'breakdown parses async named regular function');
      }
    }
  ]
});
