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

    Columns: light and dark side by side. Each column resolves values in a sub-context whose theme is a copy of the
    live theme with only activeVariants.color changed; both token lookups read ctx.theme, so the copy gets that
    colour's values, override rows included, while the page keeps its own (TokenColumnsJSTest proves it). The copies
    are made again when the live theme's variants change and when cssTokenOverrideService reloads its rows.

    Switches: every other variant axis (a token's variantKey other than color) with at least one variant, from the
    token's own variants or from override rows (cssTokenOverrideService.variantsOf), gets a radio group. Its first
    choice is the default, which deletes the axis from activeVariants; defaultLabels names it per axis.
    Each pick publishes variantPicked with the axis and the value ('' for the default), after the theme holds it.
    An app adds to a pick with a listener, on: [ 'this.variantPicked' ], called with (sub, topic, axis, value),
    instead of replacing pickVariant.
  `,

  requires: [ 'foam.u2.view.RadioView' ],

  imports: [
    'cssTokenOverrideService?',
    'theme?'
  ],

  css: `
    << {
      display: flex;
      flex-direction: column;
      gap: $space-6;
      min-width: 0;
    }
    <<toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: $space-4;
    }
    <<heads {
      display: grid;
      grid-template-columns: minmax(14rem, 2fr) repeat(auto-fit, minmax(10rem, 1fr));
      gap: $space-4;
      color: $textSecondary;
    }
    <<group {
      display: flex;
      flex-direction: column;
      gap: $space-3;
      min-width: 0;
    }
    <<axis {
      display: flex;
      flex-direction: column;
      gap: $space-1;
    }
    <<cell { min-width: 0; }
    <<same { color: $textTertiary; }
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
    { name: 'OTHER',    message: 'Other' },
    { name: 'LIGHT',    message: 'Light' },
    { name: 'DARK',     message: 'Dark' },
    { name: 'SAME',     message: 'Same' },
    { name: 'DEFAULT',  message: 'Default' },
    { name: 'CONTROL',  message: 'Control' },
    { name: 'FILTER_PLACEHOLDER', message: 'Filter by name' }
  ],

  properties: [
    {
      class: 'String',
      name: 'filter',
      documentation: 'Shows only tokens whose name contains this text, any case; a group with none left hides.',
      view: function(_, X) {
        return { class: 'foam.u2.ClearableSearchField', onKey: true, placeholder: X.data.FILTER_PLACEHOLDER };
      }
    },
    {
      class: 'Array',
      name: 'columns',
      documentation: '[ { id, label, x } ]: one per choice of the color axis; x resolves values for that choice.',
      factory: function() { return this.makeColumns_(); }
    },
    {
      class: 'Map',
      name: 'defaultLabels',
      documentation: 'Axis to the label of its default choice, as { density: "Comfortable" }; Default otherwise.'
    },
    {
      class: 'Map',
      name: 'valueSlots_',
      documentation: 'valueOf slots by token name and column, so each pair has one slot however often it is drawn.'
    },
    {
      class: 'Int',
      name: 'rowsLoaded_',
      documentation: 'Counts the override service reloads; axes depends on it.'
    },
    {
      class: 'Array',
      name: 'axes',
      factory: null, // Array's own factory would win over the expression and axes would stay [].
      documentation: `[ { id, choices } ] for each variant axis but color that has a variant; choices are
        [ value, label ] pairs, the default ('') first. Made again only when the override rows reload (rowsLoaded_),
        not on a pick: a pick moves activeVariants, and remaking axes then would redraw the radios and lose focus.`,
      expression: function(rowsLoaded_, defaultLabels) {
        var self = this;
        var keys = {};
        this.tokens().forEach(function(t) {
          if ( ! t.variantKey || t.variantKey === 'color' ) return;
          var axis = keys[t.variantKey] || ( keys[t.variantKey] = [] );
          var named = Object.keys(t.variants || {});
          // A row names its token bare or with the class (foam.u2.CSSTokens.space-4); the page reads both.
          if ( self.cssTokenOverrideService ) {
            named = named.concat(
              self.cssTokenOverrideService.variantsOf(t.name),
              self.cssTokenOverrideService.variantsOf(foam.u2.CSSTokens.id + '.' + t.name));
          }
          named.forEach(function(k) { if ( axis.indexOf(k) === -1 ) axis.push(k); });
        });
        return Object.keys(keys).filter(function(a) { return keys[a].length; }).map(function(a) {
          return {
            id: a,
            choices: [ [ '', defaultLabels[a] || self.DEFAULT ] ].concat(keys[a].map(function(k) { return [ k, foam.String.labelize(k) ]; }))
          };
        });
      }
    },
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
        // Controls: inputHeight draws a control box that high; the paddings, radius and icon show their values.
        var control = function(args) { return sample(args.token.name === 'inputHeight' ? 'height' : '', self.CONTROL); };
        return [
          group(this.SURFACES, named(/^background/), colour),
          group(this.TEXT,     named(/^(text|link$)/), colour),
          group(this.BORDERS,  named(/^border/), colour),
          group(this.STATUS,   named(/^(status|destructive$|info$|warn$|success$)/), colour),
          group(this.HINTS,    named(/^hint/), colour),
          // Controls before Palette: dropdownIcon is a ColorToken, and Palette takes every ColorToken left.
          group(this.CONTROLS, named(/^(input|dropdownIcon$)/), control),
          group(this.PALETTE,  this.INSTANCE_OF(foam.u2.ColorToken), colour, { class: 'foam.core.theme.TokenRampsView' }),
          group(this.TYPE,     named(/^(header|body)-/), sample('font-size', 'Aa')),
          group(this.FONTS,    named(/^font/)),
          group(this.SPACING,  named(/^space-/), sample('width')),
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
    function render() {
      var self = this;
      this.addClass();
      this.start().addClass(this.myClass('toolbar'))
        .startContext({ data: this }).add(this.FILTER).endContext()
        .add(this.dynamic(function(axes) {
          axes.forEach(function(a) { self.renderAxis(this, a); }, this);
        }))
      .end();
      var heads = this.start().addClass(this.myClass('heads')).attrs({ 'aria-hidden': 'true' }).start('span').end();
      this.columns.forEach(function(c) { heads.start('span').addClass('p-label').add(c.label).end(); });
      heads.end();
      this.placed().forEach(function(p) {
        if ( ! p.tokens.length ) return;
        self.start('section').addClass(self.myClass('group'))
          .attrs({ 'data-group': p.group.label, 'aria-label': p.group.label })
          .show(self.matchesAny(p.tokens.reduce(function(names, t) { return names.concat(self.searchNames(p.group, t)); }, [])))
          .start('h2').addClass('h400').add(p.group.label).end()
          .tag(p.group.view, { group: p.group, tokens: p.tokens, parent: self })
        .end();
      });
      if ( this.theme ) this.onDetach(this.theme.activeVariants$.sub(this.onThemeChange));
      if ( this.cssTokenOverrideService ) this.onDetach(this.cssTokenOverrideService.cacheUpdated.sub(this.onRowsChange));
    },

    function renderAxis(e, axis) {
      /** A radio group for one variant axis; choosing sets the live theme's variant (pickVariant). */
      var self = this;
      var radio = this.RadioView.create({
        choices: axis.choices,
        data: ( this.theme && this.theme.activeVariants[axis.id] ) || '',
        isHorizontal: true,
        columns: -1
      }, this);
      radio.data$.sub(function() { self.pickVariant(axis.id, radio.data); });
      e.start().addClass(this.myClass('axis')).attrs({ 'data-axis': axis.id, role: 'group', 'aria-label': axis.id })
        .start('span').addClass('p-label').add(foam.String.labelize(axis.id)).end()
        .add(radio)
      .end();
    },

    function pickVariant(axis, value) {
      /** Sets the live theme's variant for axis to value; '' (the default) deletes the axis. Then publishes
          variantPicked(axis, value), when the theme already holds the pick. */
      var variants = Object.assign({}, this.theme.activeVariants);
      if ( value ) variants[axis] = value; else delete variants[axis];
      this.theme.activeVariants = variants;
      // With useVariants on, the window already reloads the styles on every activeVariants change (Window.js).
      if ( ! this.theme.useVariants ) foam.u2.CSS.reloadStyles(this.__subContext__);
      this.variantPicked.pub(axis, value);
    },

    function makeColumns_() {
      var self = this;
      return [ [ 'light', this.LIGHT ], [ 'dark', this.DARK ] ].map(function([ id, label ]) {
        var copy = self.theme ? self.theme.clone(self.__subContext__) : foam.core.theme.Theme.create({}, self);
        copy.activeVariants = Object.assign({}, self.theme && self.theme.activeVariants, { color: id });
        return { id: id, label: label, x: self.__subContext__.createSubContext({ theme: copy }) };
      });
    },

    function valueOf(name, i) {
      /** A slot on token name's value in column i, read again whenever the columns are made again. */
      var key = name + ' ' + i;
      return this.valueSlots_[key] || ( this.valueSlots_[key] = this.slot(function(columns) {
        return foam.CSS.returnTokenValue('$' + name, foam.u2.CSSTokens, columns[i].x);
      }) );
    },

    function cell(e, group, token, i) {
      /** Column i's cell of token in element e: its sample, or Same when it equals the first column's value. */
      var value$ = this.valueOf(token.name, i);
      // The column heads are aria-hidden, so each cell names its column.
      var c = e.start().addClass(this.myClass('cell'))
        .attrs({ 'data-column': this.columns[i].id, role: 'group', 'aria-label': this.columns[i].label });
      if ( i === 0 ) {
        c.tag(group.sample, { token: token, value$: value$ });
      } else {
        var same$ = foam.lang.ExpressionSlot.create({
          args: [ this.valueOf(token.name, 0), value$ ],
          code: function(first, mine) { return first === mine; }
        });
        c.start().show(same$.map(function(s) { return ! s; })).tag(group.sample, { token: token, value$: value$ }).end()
         .start('span').addClass(this.myClass('same'), 'p-legal').show(same$).add(this.SAME).end();
      }
      c.end();
    },

    function hasForms(group, token) {
      /** Whether token's line lists the derived forms: a ColorToken in a group that samples colours. A ColorToken
          whose value is no colour (dropdownIcon, in Controls) cannot derive $hover, and the derivation throws. */
      return foam.u2.ColorToken.isInstance(token) && group.sample.cssProperty === 'background';
    },

    function searchNames(group, token) {
      /** The names the filter finds token by: its own and its derived forms (backgroundBrand$hover). */
      var names = [ token.name ];
      if ( this.hasForms(group, token) ) {
        token.forms().forEach(function(form) { names.push(token.name + '$' + form); });
      }
      return names;
    },

    function matchesAny(names) {
      /** A slot: true when the filter is empty or one of names contains it, any case; a leading $ is ignored. */
      var lower = names.map(function(n) { return n.toLowerCase(); });
      return this.filter$.map(function(f) {
        f = ( f || '' ).replace(/^\$/, '').toLowerCase();
        return ! f || lower.some(function(n) { return n.indexOf(f) !== -1; });
      });
    },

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
  ],

  listeners: [
    {
      name: 'onThemeChange',
      isMerged: true,
      delay: 16,
      documentation: 'The live variants moved: make the column copies again.',
      code: function() { this.columns = this.makeColumns_(); }
    },
    {
      name: 'onRowsChange',
      isMerged: true,
      delay: 16,
      documentation: 'The override rows reloaded: the columns resolve again and a new variant may need a switch.',
      code: function() {
        this.rowsLoaded_++;
        this.columns = this.makeColumns_();
      }
    }
  ],

  topics: [ 'variantPicked' ]
});
