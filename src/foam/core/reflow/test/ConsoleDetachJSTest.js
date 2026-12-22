/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.test',
  name: 'ConsoleDetachJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `A Console watches its value, which outlives the Console: deepSub
    listens to every property of the value, and the Console listens to the
    value's script. Both listeners must go when the Console is removed;
    otherwise the value keeps the Console and everything it drew.`,

  requires: [
    'foam.core.reflow.Console',
    'foam.core.reflow.Flow'
  ],

  methods: [
    async function runTest(x) {
      var flow = this.Flow.create({ name: 'leakCheck' });
      var c    = this.Console.create({ value: flow }, x);
      // Record the Console's subscriptions to the value's script, to see them detach.
      var scriptSubs = [];
      var sub        = flow.sub;
      flow.sub = function() {
        var s = sub.apply(this, arguments);
        if ( arguments[1] === 'script' && arguments[arguments.length - 1] === c.onScriptChange ) {
          var detach = s.detach;
          s.detach = function() { s.detached_ = true; return detach.apply(this, arguments); };
          scriptSubs.push(s);
        }
        return s;
      };
      // description is watched only by deepSub
      var watched = () => c.value.hasListeners('propertyChange', 'description');
      c.write();
      try {
        for ( var i = 0 ; i < 200 && ! watched() ; i++ ) await new Promise(r => setTimeout(r, 25));
        x.test(watched(), 'a drawn Console watches the value\'s description (deepSub)');
        x.test(scriptSubs.length > 0 && scriptSubs.every(s => ! s.detached_), 'a drawn Console listens to the value\'s script');

        c.remove();
        x.test(! watched(), 'a removed Console no longer watches the value\'s description (deepSub)');
        x.test(scriptSubs.every(s => s.detached_), 'a removed Console no longer listens to the value\'s script');
      } finally {
        if ( ! c.isDetached() ) c.remove();
      }
    }
  ]
});
