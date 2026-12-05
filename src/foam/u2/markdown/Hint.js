/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.markdown',
  name: 'Hint',
  extends: 'foam.u2.Controller',
  documentation: `
    Renders a body of text within a "hint" box
  `,

  requires: [ 'foam.u2.tag.Image' ],

  css: `
    <<icon {
      color: currentColor;
      flex: 0 0 24px;
      height: 24px;
      margin-right: 8px;
    }

    <<icon svg {
      width: 100%;
      height: 100%;
    }

    <<box {
      margin: 8px;
      padding: 8px;
      border: 2px solid;
      border-radius: 8px;
      display: flex;
      align-items: flex-start;
      overflow-wrap: anywhere;
    }

    <<box > * {
      min-width: 0;
    }

    <<title {
      font-weight: $font-medium;
      margin-bottom: 4px;
    }

    <<hint {
      color: $hintText;
      background-color: $hintBackground;
      border-color: $hintBorder;
    }

    <<important {
      color: $hintImportantText;
      background-color: $hintImportantBackground;
      border-color: $hintImportantBorder;
    }

    <<warning {
      color: $hintWarningText;
      background-color: $hintWarningBackground;
      border-color: $hintWarningBorder;
    }

    <<danger {
      color: $hintDangerText;
      background-color: $hintDangerBackground;
      border-color: $hintDangerBorder;
    }

    <<success {
      color: $hintSuccessText;
      background-color: $hintSuccessBackground;
      border-color: $hintSuccessBorder;
    }
  `,

  properties: [
    {
      class: 'Enum',
      of: 'foam.u2.markdown.HintCategory',
      name: 'category',
      attribute: true,
      adapt: function(old, nu) {
        var E = foam.u2.markdown.HintCategory;
        if ( E.isInstance(nu) ) return nu; // If we we're passed an enum we're all good!
        if ( foam.String.isInstance(nu) ) { // If we're passed a string...
          var v = E[nu.toUpperCase()]; // ...it needs to be converted into an enum
          if ( v ) return v;
        }
        return old || E.HINT; // Default to hint if anything goes wrong
      }
    },
    {
      class: 'String',
      name: 'title',
      attribute: true,
      documentation: `
        Optional bold first line above the hint's text, as in
        <hint category="warning" title="Warning">. A GitHub alert such as
        "> [!TIP]" sets it to "Tip". Without it the hint shows only its text.
      `
    },
    {
      class: 'String',
      name: 'iconName',
      expression: function(category) {
        return category && category.glyphName || 'hintInfo';
      }
    }
  ],

  methods: [
    function render() {
      this.SUPER();
      var self = this;

      this
        .addClass()
        .addClass(this.myClass('box'))
        .addClass(this.category$.map(function(c) {
          return self.myClass(c && c.cssClass ? c.cssClass : 'hint');
        }))
        .start()
          .addClass(this.myClass('icon'))
          .add(this.iconName$.map(function(n) {
            return self.Image.create({
              glyph:    n || 'documentation',
              embedSVG: true
            }, self);
          }))
        .end()
        // The hint's own text goes in this wrapper, below the title, so its
        // paragraphs stack instead of sitting side by side in the flex row.
        .start('div', null, this.content$)
          .start()
            .addClass(this.myClass('title'))
            .show(this.title$.map(t => !! t))
            .add(this.title$)
          .end()
        .end();
    }
  ]
});

foam.SCRIPT({
  package: 'foam.u2.markdown',
  name: 'HintTagScript',
  documentation: 'Registers hint custom elements for use in markdown',

  code: function() {
    foam.__context__.registerElement(foam.u2.markdown.Hint); // <hint>
  }
});