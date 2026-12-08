/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.theme.test',
  name: 'DesignTokensViewJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `
    DesignTokensView: every CSS token of foam.u2.CSSTokens is placed in exactly one group, the first whose
    predicate is true, so a token an app adds is shown too, under Other when no group fits.
  `,

  methods: [
    async function runTest(x) {
      this.testGroups(x);
    },

    function testGroups(x) {
      foam.CLASS({
        package: 'foam.core.theme.test',
        name: 'DesignTokensViewTestRefinement',
        refines: 'foam.u2.CSSTokens',
        cssTokens: [ { name: 'fc1OtherToken', value: '3px' } ]
      });
      var view = foam.core.theme.DesignTokensView.create({}, x);
      var placed = view.placed();
      var groupOf = {};
      var count = {};
      placed.forEach(function(p) {
        p.tokens.forEach(function(t) {
          groupOf[t.name] = p.group.label;
          count[t.name] = ( count[t.name] || 0 ) + 1;
        });
      });
      var all = foam.u2.CSSTokens.getAxiomsByClass(foam.u2.CSSToken);
      x.test(all.every(function(t) { return count[t.name] === 1; }),
        'every one of the ' + all.length + ' tokens is in exactly one group');

      var expectIn = function(name, label) {
        x.test(groupOf[name] === label, name + ' is in ' + label + ' (got ' + groupOf[name] + ')');
      };
      expectIn('backgroundDefault', 'Surfaces');
      expectIn('textDefault',       'Text');
      expectIn('link',              'Text');
      expectIn('borderDefault',     'Borders');
      expectIn('destructive',       'Status');
      expectIn('statusInfoText',    'Status');
      expectIn('hintBackground',    'Hints');
      expectIn('destructive400',    'Palette');
      expectIn('blue400',           'Palette');
      expectIn('white',             'Palette');
      expectIn('header-xl',         'Type');
      expectIn('space-4',           'Spacing');
      expectIn('inputHeight',       'Controls');
      expectIn('radius-md',         'Radius');
      expectIn('shadow-lg',         'Shadow');
      expectIn('z-nav',             'Layers');
      expectIn('colorScheme',       'Other');
      expectIn('fc1OtherToken',     'Other');
      var motion = all.filter(function(t) { return /^(duration|ease)-/.test(t.name); });
      x.test(motion.length > 0 && motion.every(function(t) { return groupOf[t.name] === 'Motion'; }),
        'every duration- and ease- token is in Motion');
    }
  ]
});
