/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.test',
  name: 'ActionViewToolTipDetachJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `An action belongs to its class and outlives its buttons. A
    button follows the action's toolTip while it is drawn and lets go when it is
    removed; otherwise the action keeps every button ever drawn from it, with
    the button's data.`,

  requires: [
    'foam.lang.Action',
    'foam.u2.ActionView'
  ],

  methods: [
    function runTest(x) {
      var action = this.Action.create({ name: 'leakCheck', toolTip: 'one', code: function() {} });
      var view   = this.ActionView.create({ action: action, data: foam.lang.FObject.create() }, x);
      view.write();
      try {
        x.test(view.tooltip === 'one', 'a drawn button starts with the action\'s toolTip, got ' + view.tooltip);
        action.toolTip = 'two';
        x.test(view.tooltip === 'two', 'a new toolTip on the action reaches a drawn button, got ' + view.tooltip);
        view.remove();
        action.toolTip = 'three';
        x.test(view.tooltip !== 'three', 'a new toolTip does not reach a removed button, got ' + view.tooltip);
      } finally {
        if ( ! view.isDetached() ) view.remove();
      }
    }
  ]
});
