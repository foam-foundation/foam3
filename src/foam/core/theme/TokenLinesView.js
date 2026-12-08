/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.theme',
  name: 'TokenLinesView',
  extends: 'foam.u2.View',

  documentation: `
    The default body of a TokenGroup on DesignTokensView: one line per token, with its CSS name, its description,
    a ColorToken's derived forms, and one cell per colour column (parent.cell draws it).
  `,

  css: `
    << {
      display: flex;
      flex-direction: column;
      gap: $space-3;
    }
    <<line {
      display: grid;
      grid-template-columns: minmax(14rem, 2fr) repeat(auto-fit, minmax(10rem, 1fr));
      gap: $space-2 $space-4;
      align-items: start;
      min-width: 0;
    }
    <<about {
      display: flex;
      flex-direction: column;
      gap: $space-1;
      min-width: 0;
    }
    <<name { overflow-wrap: anywhere; }
    <<description { color: $textSecondary; }
    <<forms {
      display: flex;
      flex-wrap: wrap;
      gap: $space-1 $space-3;
      color: $textTertiary;
    }
    <<form {
      display: inline-flex;
      align-items: center;
      gap: $space-1;
    }
  `,

  properties: [
    { class: 'FObjectProperty', of: 'foam.core.theme.TokenGroup', name: 'group' },
    { class: 'Array', name: 'tokens' },
    { name: 'parent', documentation: 'The DesignTokensView that draws the cells and knows the filter.' }
  ],

  methods: [
    function render() {
      var self = this;
      this.addClass();
      this.tokens.forEach(function(t) {
        var line = self.start().addClass(self.myClass('line'))
          .attrs({ 'data-token': t.name })
          .show(self.parent.matches(t.name));
        var about = line.start().addClass(self.myClass('about'));
        about.start('span').addClass(self.myClass('name'), 'p-semiBold').add('$' + t.name).end();
        if ( t.description ) about.start('span').addClass(self.myClass('description'), 'p-legal').add(t.description).end();
        // Forms only where the group samples colours: a ColorToken whose value is no colour (dropdownIcon, in
        // Controls) cannot derive $hover, and the derivation throws.
        if ( foam.u2.ColorToken.isInstance(t) && self.group.sample.cssProperty === 'background' ) {
          var forms = about.start().addClass(self.myClass('forms'));
          self.parent.FORMS.forEach(function(form) {
            var name = t.name + '$' + form;
            forms.start('span').addClass(self.myClass('form'), 'p-legal').attrs({ 'data-form': '$' + name })
              .tag(self.group.sample, { token: t, value$: self.parent.valueOf(name, 0), showValue: false, small: true })
              .add('$' + form)
            .end();
          });
          forms.end();
        }
        about.end();
        self.parent.columns.forEach(function(c, i) { self.parent.cell(line, self.group, t, i); });
        line.end();
      });
    }
  ]
});
