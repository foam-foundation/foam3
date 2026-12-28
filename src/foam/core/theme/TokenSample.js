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
    sample (font-size, with text), a spacing bar (width), a corner (border-radius), a shadow (box-shadow) or a
    control box as high as the value (height, with text).
    With no cssProperty only the value is shown. The box carries the value as its one inline style (cssProperty set
    to value); the rest of each kind of box is a rule in css below. Not a custom property: u2's style() assigns
    element.style[key], which ignores names that start with two dashes.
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
    <<small <<box { width: $space-4; height: $space-4; }
    <<font-size <<box { width: auto; height: auto; border: none; line-height: 1; }
    <<width <<box { height: $space-2; border: none; background: $backgroundBrand; }
    <<border-radius <<box { background: $backgroundSecondary; }
    <<box-shadow <<box { border: none; background: $backgroundDefault; }
    <<height <<box {
      display: flex;
      align-items: center;
      width: auto;
      padding: 0 $inputHorizontalPadding;
      border-color: $borderDefault;
      border-radius: $inputBorderRadius;
      background: $backgroundDefault;
    }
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
      documentation: 'background, font-size, width, border-radius, box-shadow or height; empty shows the value alone.'
    },
    {
      class: 'Boolean',
      name: 'showValue',
      documentation: 'False draws the box alone, as a palette step, whose value is in a title instead.',
      value: true
    },
    {
      class: 'Boolean',
      name: 'small',
      documentation: 'A half-size box, as for the derived forms listed under a token.'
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
        var style = {};
        style[this.cssProperty] = this.value$;
        this.addClass(this.myClass(this.cssProperty))
          .enableClass(this.myClass('small'), this.small)
          .start()
            .addClass(this.myClass('box'))
            .attrs({ 'aria-hidden': 'true' })
            // lint-ok: inline-style the token value is the data shown; css above decides the rest of the box
            .style(style)
            .add(this.text)
          .end();
      }
      if ( this.showValue ) this.start('span').addClass(this.myClass('value'), 'p-legal').add(this.value$).end();
    }
  ]
});
