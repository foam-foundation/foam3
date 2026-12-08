/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.theme',
  name: 'TokenSample',
  extends: 'foam.u2.View',

  documentation: `
    One token value drawn as a small box with one CSS property set to it: a colour swatch (background), a type
    sample (font-size, with text), a spacing bar (width), a corner (border-radius) or a shadow (box-shadow).
    With no cssProperty only the value is shown. The value reaches the CSS as the custom property --token-value,
    so each kind of box is a rule in css below and the element carries no style of its own beyond that one value.
  `,

  css: `
    << {
      display: inline-flex;
      align-items: center;
      gap: $space-2;
      min-width: 0;
    }
    <<box {
      flex: none;
      width: $space-8;
      height: $space-8;
      border: 1px solid $borderLight;
      border-radius: $radius-sm;
    }
    <<background <<box { background: var(--token-value); }
    <<font-size <<box { width: auto; height: auto; border: none; font-size: var(--token-value); line-height: 1; }
    <<width <<box { width: var(--token-value); height: $space-2; border: none; background: $backgroundBrand; }
    <<border-radius <<box { border-radius: var(--token-value); background: $backgroundSecondary; }
    <<box-shadow <<box { border: none; box-shadow: var(--token-value); background: $backgroundDefault; }
    <<value {
      color: $textSecondary;
      overflow-wrap: anywhere;
    }
  `,

  properties: [
    {
      class: 'String',
      name: 'value'
    },
    {
      class: 'FObjectProperty',
      of: 'foam.u2.CSSToken',
      name: 'token'
    },
    {
      class: 'String',
      name: 'cssProperty',
      documentation: 'background, font-size, width, border-radius or box-shadow; empty shows the value alone.'
    },
    {
      class: 'Boolean',
      name: 'showValue',
      documentation: 'False draws the box alone, as a palette step, whose value is in a title instead.',
      value: true
    },
    {
      class: 'String',
      name: 'text',
      documentation: 'Drawn inside the box, as Aa for a font size.'
    }
  ],

  methods: [
    function render() {
      var self = this;
      this.addClass();
      if ( this.cssProperty ) {
        this.addClass(this.myClass(this.cssProperty))
          .start()
            .addClass(this.myClass('box'))
            .attrs({ 'aria-hidden': 'true' })
            // lint-ok: inline-style the token value is the data shown; css above decides what it paints
            .style({ '--token-value': this.value$ })
            .add(this.text)
          .end();
      }
      if ( this.showValue ) this.start('span').addClass(this.myClass('value'), 'p-legal').add(this.value$).end();
    }
  ]
});
