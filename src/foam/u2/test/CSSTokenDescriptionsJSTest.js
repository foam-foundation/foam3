/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.test',
  name: 'CSSTokenDescriptionsJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `Every semantic colour token (the background, text, border, status and hint families) says what it
    is for in its description, which the Design tokens screen shows under its name.`,

  methods: [
    function runTest(x) {
      var families = /^(background|text|link$|border|status|hint)/;
      var tokens = foam.u2.CSSTokens.getAxiomsByClass(foam.u2.ColorToken).filter(function(t) {
        return families.test(t.name);
      });
      x.test(tokens.length >= 50, 'the five families hold the semantic colour tokens: ' + tokens.length);
      var missing = tokens.filter(function(t) { return ! t.description || ! t.description.trim(); });
      x.test(missing.length === 0, 'every semantic colour token has a description; missing: ' +
        missing.map(function(t) { return t.name; }).join(', '));
    }
  ]
});
