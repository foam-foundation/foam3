/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.theme',
  name: 'TokenRampsView',
  extends: 'foam.u2.View',

  documentation: `
    The Palette group on DesignTokensView: one line per colour ramp, the token name without its trailing step
    number (blue50 ... blue700 is the blue ramp; white, with no step, is a ramp of one). Each step is a swatch per
    colour column with its step number; its value is in the swatch's title.
  `,

  css: `
    << {
      display: flex;
      flex-direction: column;
      gap: $space-3;
    }
    <<ramp {
      display: grid;
      grid-template-columns: minmax(8rem, 1fr) 4fr;
      gap: $space-2 $space-4;
      align-items: center;
      min-width: 0;
    }
    <<steps {
      display: flex;
      flex-wrap: wrap;
      gap: $space-2;
      min-width: 0;
    }
    <<step {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: $space-1;
    }
    <<number { color: $textTertiary; }
  `,

  properties: [
    { class: 'FObjectProperty', of: 'foam.core.theme.TokenGroup', name: 'group' },
    { class: 'Array', name: 'tokens' },
    { name: 'parent', documentation: 'The DesignTokensView that resolves values and knows the filter.' }
  ],

  methods: [
    function ramps() {
      /** [ { name, tokens } ] in the order the ramps first appear. */
      var byName = {}, order = [];
      this.tokens.forEach(function(t) {
        var name = t.name.replace(/\d+$/, '');
        if ( ! byName[name] ) { byName[name] = []; order.push(name); }
        byName[name].push(t);
      });
      return order.map(function(name) { return { name: name, tokens: byName[name] }; });
    },

    function render() {
      var self = this;
      this.addClass();
      this.ramps().forEach(function(r) {
        var names = r.tokens.map(function(t) { return t.name; });
        var line = self.start().addClass(self.myClass('ramp')).attrs({ 'data-ramp': r.name })
          .show(self.parent.matchesAny(names));
        line.start('code').addClass('p-semiBold').add(r.name).end();
        var steps = line.start().addClass(self.myClass('steps'));
        r.tokens.forEach(function(t) {
          var step = steps.start().addClass(self.myClass('step')).attrs({ 'data-token': t.name })
            .show(self.parent.matchesAny([ t.name ]));
          self.parent.columns.forEach(function(c, i) {
            var value$ = self.parent.valueOf(t.name, i);
            step.start().attrs({ 'data-column': c.id, title: value$ })
              .tag(self.group.sample, { token: t, value$: value$, showValue: false })
            .end();
          });
          step.start('span').addClass(self.myClass('number'), 'p-legal').add(t.name.slice(r.name.length) || r.name).end();
          step.end();
        });
        steps.end();
        line.end();
      });
    }
  ]
});
