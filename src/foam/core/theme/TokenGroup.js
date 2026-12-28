/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.theme',
  name: 'TokenGroup',

  documentation: `
    One group of CSS tokens on DesignTokensView: a heading, which tokens belong (a predicate over a
    foam.u2.CSSToken, as a CannedQuery's predicate picks rows), how one value is drawn (sample) and how the group
    is laid out (view). A token goes in the first group of the view's list whose predicate is true.
  `,

  properties: [
    {
      class: 'String',
      name: 'label'
    },
    {
      class: 'foam.mlang.predicate.PredicateProperty',
      name: 'predicate',
      documentation: 'Which tokens belong, tested on the foam.u2.CSSToken axiom.'
    },
    {
      class: 'foam.u2.ViewSpec',
      name: 'sample',
      documentation: 'Draws one value; it is given value (the resolved value) and token. A function picks per token.',
      value: { class: 'foam.core.theme.TokenSample' }
    },
    {
      class: 'foam.u2.ViewSpec',
      name: 'view',
      documentation: 'Lays out the group; it is given group, tokens and the DesignTokensView as parent.',
      value: { class: 'foam.core.theme.TokenLinesView' }
    }
  ]
});
