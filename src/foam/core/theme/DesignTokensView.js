/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.theme',
  name: 'DesignTokensView',
  extends: 'foam.u2.View',

  documentation: `
    Every CSS token of foam.u2.CSSTokens, the theme's base tokens, grouped. The tokens are read from the class
    (its foam.u2.CSSToken axioms), so a token an app adds in a refinement of foam.u2.CSSTokens is shown too.

    Groups: each TokenGroup in groups has a predicate over the token; a token goes in the first group whose
    predicate is true, and the last group (Other, TRUE) takes whatever no other group took. To add a group, refine
    the groups factory or pass groups in the menu's view spec.
  `,

  messages: [
    { name: 'SURFACES', message: 'Surfaces' },
    { name: 'TEXT',     message: 'Text' },
    { name: 'BORDERS',  message: 'Borders' },
    { name: 'STATUS',   message: 'Status' },
    { name: 'HINTS',    message: 'Hints' },
    { name: 'PALETTE',  message: 'Palette' },
    { name: 'TYPE',     message: 'Type' },
    { name: 'FONTS',    message: 'Fonts' },
    { name: 'SPACING',  message: 'Spacing' },
    { name: 'CONTROLS', message: 'Controls' },
    { name: 'RADIUS',   message: 'Radius' },
    { name: 'SHADOW',   message: 'Shadow' },
    { name: 'LAYERS',   message: 'Layers' },
    { name: 'MOTION',   message: 'Motion' },
    { name: 'OTHER',    message: 'Other' }
  ],

  properties: [
    {
      class: 'FObjectArray',
      of: 'foam.core.theme.TokenGroup',
      name: 'groups',
      documentation: 'In order: a token goes in the first group whose predicate is true.',
      factory: function() {
        var self = this;
        var named = function(pattern) { return self.REG_EXP(foam.u2.CSSToken.NAME, pattern); };
        var sample = function(cssProperty, text) {
          return { class: 'foam.core.theme.TokenSample', cssProperty: cssProperty, text: text || '' };
        };
        var group = function(label, predicate, s, view) {
          var g = { label: label, predicate: predicate, sample: s || sample('') };
          if ( view ) g.view = view;
          return foam.core.theme.TokenGroup.create(g, self);
        };
        var colour = sample('background');
        return [
          group(this.SURFACES, named(/^background/), colour),
          group(this.TEXT,     named(/^(text|link$)/), colour),
          group(this.BORDERS,  named(/^border/), colour),
          group(this.STATUS,   named(/^(status|destructive$|info$|warn$|success$)/), colour),
          group(this.HINTS,    named(/^hint/), colour),
          group(this.PALETTE,  this.INSTANCE_OF(foam.u2.ColorToken), colour, { class: 'foam.core.theme.TokenRampsView' }),
          group(this.TYPE,     named(/^(header|body)-/), sample('font-size', 'Aa')),
          group(this.FONTS,    named(/^font/)),
          group(this.SPACING,  named(/^space-/), sample('width')),
          group(this.CONTROLS, named(/^(input|dropdownIcon$)/)),
          group(this.RADIUS,   named(/^radius/), sample('border-radius')),
          group(this.SHADOW,   named(/^shadow/), sample('box-shadow')),
          group(this.LAYERS,   named(/^z-/)),
          group(this.MOTION,   named(/^(duration|ease)-/)),
          group(this.OTHER,    this.TRUE)
        ];
      }
    }
  ],

  methods: [
    function tokens() {
      return foam.u2.CSSTokens.getAxiomsByClass(foam.u2.CSSToken);
    },

    function placed() {
      /** Each group with its tokens, in the groups' order; a token is in the first group whose predicate is true. */
      var groups = this.groups;
      var placed = groups.map(function(g) { return { group: g, tokens: [] }; });
      this.tokens().forEach(function(t) {
        for ( var i = 0 ; i < groups.length ; i++ ) {
          if ( groups[i].predicate.f(t) ) { placed[i].tokens.push(t); return; }
        }
      });
      return placed;
    }
  ]
});
