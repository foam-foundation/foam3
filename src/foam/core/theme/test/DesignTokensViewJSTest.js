/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// An app adds to a pick with a declared listener in a refinement, replacing no method. Top level, so it loads at
// boot as an app's refinement does: a class keeps its init agents (on: subscriptions) once it has an instance.
foam.CLASS({
  package: 'foam.core.theme.test',
  name: 'DesignTokensViewPickRefinement',
  refines: 'foam.core.theme.DesignTokensView',

  properties: [ { class: 'Array', name: 'heardForTest_' } ],

  listeners: [
    {
      name: 'onVariantPickedForTest',
      on: [ 'this.variantPicked' ],
      code: function(sub, topic, axis, value) {
        this.heardForTest_ = this.heardForTest_.concat([ [ topic, axis, value, this.theme.activeVariants[axis] ] ]);
      }
    }
  ]
});

foam.CLASS({
  package: 'foam.core.theme.test',
  name: 'DesignTokensViewJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `
    DesignTokensView: every CSS token of foam.u2.CSSTokens is placed in exactly one group, the first whose
    predicate is true, so a token an app adds is shown too, under Other when no group fits. A pick publishes
    variantPicked, which an app hears with a declared listener; Controls draws inputHeight as a control box.
  `,

  methods: [
    async function runTest(x) {
      await this.testSwitches(x);
      await this.testMenu(x);
      this.testGroups(x);
      await this.testDrawing(x);
    },

    async function testMenu(x) {
      // Opens the screen the way the app does: the admin.design-tokens menu row and its view spec.
      var menu = await x.menuDAO.find('admin.design-tokens');
      x.test(!! menu, 'the admin.design-tokens menu row loads');
      if ( ! menu ) return;
      x.test(menu.parent === 'admin', 'the menu sits under admin');
      var view = foam.u2.ViewSpec.createView(menu.handler.view, {}, null, x);
      x.test(foam.core.theme.DesignTokensView.isInstance(view), "the menu's view is a DesignTokensView");
      view.write(x.document.body);
      var found = false;
      for ( var i = 0 ; i < 40 && ! found ; i++ ) {
        found = !! view.el_() && !! view.el_().querySelector('[data-token="backgroundDefault"]');
        if ( ! found ) await new Promise(function(r) { setTimeout(r, 100); });
      }
      x.test(found, 'the screen opened from the menu draws backgroundDefault');
      view.remove();
    },

    async function testSwitches(x) {
      var tokenDAO = foam.dao.EasyDAO.create({ of: foam.core.theme.customisation.CSSTokenOverride, daoType: 'MDAO' });
      var theme = foam.core.theme.Theme.create({ id: 'test-theme', activeVariants: { color: 'light' } }, x);
      x = x.createSubContext({ cssTokenOverrideDAO: tokenDAO, theme: theme });
      var service = foam.core.theme.customisation.CSSTokenOverrideService.create({}, x);
      x = x.createSubContext({ cssTokenOverrideService: service });
      await service.initLatch;
      // Polls for a state, up to 4 seconds; never a fixed wait.
      var until = async function(f) {
        for ( var i = 0 ; i < 40 && ! f() ; i++ ) await new Promise(function(r) { setTimeout(r, 100); });
        return f();
      };

      // Runs first: before any test refinement, foam3's own space-* tokens name the density axis but give it no variant.
      var plain = foam.core.theme.DesignTokensView.create({}, x);
      x.test(plain.axes.length === 0, 'foam3 alone has no switch: the density axis has no variant');

      foam.CLASS({
        package: 'foam.core.theme.test',
        name: 'DesignTokensViewSwitchRefinement',
        refines: 'foam.u2.CSSTokens',
        cssTokens: [ { name: 'fc1DensityToken', value: '8px', variantKey: 'density' } ]
      });
      await tokenDAO.put(foam.core.theme.customisation.CSSTokenOverride.create({
        theme: 'test-theme', source: 'fc1DensityToken', variants: { compact: '4px' }
      }, x));
      await until(function() { return service.variantsOf('fc1DensityToken').length === 1; });

      var view = foam.core.theme.DesignTokensView.create({ defaultLabels: { density: 'Comfortable' } }, x);
      view.write(x.document.body);
      var root = view.el_();
      var axis = function() { return root.querySelector('[data-axis="density"]'); };
      var choices = function() {
        return axis() ? Array.from(axis().querySelectorAll('label')).map(function(l) { return l.innerText.trim(); }) : [];
      };
      var radio = function(label) {
        var l = axis() && Array.from(axis().querySelectorAll('label')).find(function(e) { return e.innerText.trim() === label; });
        return l && x.document.getElementById(l.getAttribute('for'));
      };
      x.test(await until(function() { return choices().length === 2; }) &&
        choices()[0] === 'Comfortable' && choices()[1] === 'Compact',
        'an override row with a compact variant makes one density switch, Comfortable and Compact: ' + choices().join(','));
      x.test(root.querySelectorAll('[data-axis]').length === 1, 'only the density axis has a switch, color has none');
      var heading = axis().querySelector('.p-label');
      x.test(heading && heading.innerText.trim() === 'Density', 'the switch heading is labelized: ' + ( heading && heading.innerText ));

      var picked = radio('Compact');
      var columnsBefore = view.columns;
      picked.click();
      x.test(await until(function() { return theme.activeVariants.density === 'compact'; }),
        'choosing compact sets activeVariants.density to compact');
      x.test(await until(function() { return view.columns !== columnsBefore; }) && radio('Compact') === picked,
        'the pick remakes the columns but not the radios, so keyboard focus stays on the radio');
      x.test(theme.activeVariants.color === 'light', 'choosing compact keeps the color variant');
      var heard = function(i) { return JSON.stringify(view.heardForTest_[i]); };
      x.test(view.heardForTest_.length === 1 && heard(0) === JSON.stringify([ 'variantPicked', 'density', 'compact', 'compact' ]),
        "choosing compact publishes variantPicked('density', 'compact') once, after the theme holds it: " + JSON.stringify(view.heardForTest_));
      radio('Comfortable').click();
      x.test(await until(function() { return ! ( 'density' in theme.activeVariants ); }),
        'choosing the default deletes the density key: ' + JSON.stringify(theme.activeVariants));
      x.test(await until(function() { return view.heardForTest_.length === 2; }) &&
        heard(1) === JSON.stringify([ 'variantPicked', 'density', '', null ]),
        "choosing the default publishes variantPicked('density', ''), the key already gone: " + heard(1));

      await tokenDAO.put(foam.core.theme.customisation.CSSTokenOverride.create({
        theme: 'test-theme', source: 'foam.u2.CSSTokens.fc1DensityToken', variants: { roomy: '12px' }
      }, x));
      await until(function() { return service.variantsOf('foam.u2.CSSTokens.fc1DensityToken').length === 1; });
      var qualified = foam.core.theme.DesignTokensView.create({}, x);
      x.test(qualified.axes[0] && qualified.axes[0].choices.some(function(c) { return c[0] === 'roomy'; }),
        'a row that names the token with its class (foam.u2.CSSTokens.fc1DensityToken) adds its variant to the switch');

      var unlabelled = foam.core.theme.DesignTokensView.create({}, x);
      x.test(unlabelled.axes[0] && unlabelled.axes[0].choices[0][1] === unlabelled.DEFAULT,
        'with no defaultLabels the first choice is the Default message');
      view.remove();
    },

    async function testDrawing(x) {
      var tokenDAO = foam.dao.EasyDAO.create({ of: foam.core.theme.customisation.CSSTokenOverride, daoType: 'MDAO' });
      var theme = foam.core.theme.Theme.create({ id: 'test-theme', activeVariants: { color: 'light' } }, x);
      x = x.createSubContext({ cssTokenOverrideDAO: tokenDAO, theme: theme });
      var service = foam.core.theme.customisation.CSSTokenOverrideService.create({}, x);
      x = x.createSubContext({ cssTokenOverrideService: service });
      await service.initLatch;
      // Polls for a state, up to 4 seconds; never a fixed wait.
      var until = async function(f) {
        for ( var i = 0 ; i < 40 && ! f() ; i++ ) await new Promise(function(r) { setTimeout(r, 100); });
        return f();
      };

      var view = foam.core.theme.DesignTokensView.create({}, x);
      view.write(x.document.body);
      var root = view.el_();
      var copy = function(color) {
        var c = theme.clone(x);
        c.activeVariants = { color: color };
        return x.createSubContext({ theme: c });
      };
      var expected = function(name, color) { return foam.CSS.returnTokenValue('$' + name, foam.u2.CSSTokens, copy(color)); };
      var cell = function(name, column) {
        var e = root.querySelector('[data-token="' + name + '"] [data-column="' + column + '"]');
        return e ? e.innerText.trim() : null;
      };
      var shown = function(name) {
        var e = root.querySelector('[data-token="' + name + '"]');
        return !! e && e.offsetParent !== null;
      };

      var lightBg = expected('backgroundDefault', 'light'), darkBg = expected('backgroundDefault', 'dark');
      x.test(await until(function() { return cell('backgroundDefault', 'light') === lightBg; }),
        'Light cell of backgroundDefault shows its light value: ' + cell('backgroundDefault', 'light'));
      x.test(cell('backgroundDefault', 'dark') === darkBg,
        'Dark cell of backgroundDefault shows its dark value while the page is light: ' + cell('backgroundDefault', 'dark'));

      var painted = function(sel) {
        var box = root.querySelector(sel + ' .foam-core-theme-TokenSample-box');
        return box ? window.getComputedStyle(box).backgroundColor : null;
      };
      var rgb = function(hex) {
        var n = parseInt(hex.slice(1), 16);
        return 'rgb(' + ( n >> 16 ) + ', ' + ( ( n >> 8 ) & 255 ) + ', ' + ( n & 255 ) + ')';
      };
      var brandLight = expected('backgroundBrand', 'light'), brandDark = expected('backgroundBrand', 'dark');
      x.test(painted('[data-token="backgroundBrand"] [data-column="light"]') === rgb(brandLight) &&
        painted('[data-token="backgroundBrand"] [data-column="dark"]') === rgb(brandDark),
        'the backgroundBrand swatches are painted in its light and dark colours: ' +
        painted('[data-token="backgroundBrand"] [data-column="light"]') + ' / ' + painted('[data-token="backgroundBrand"] [data-column="dark"]'));
      var hover = painted('[data-form="$backgroundBrand$hover"]');
      x.test(!! hover && hover !== 'rgba(0, 0, 0, 0)', 'the $backgroundBrand$hover swatch is painted: ' + hover);

      var controlBox = function(name) {
        return root.querySelector('[data-token="' + name + '"] [data-column="light"] .foam-core-theme-TokenSample-box');
      };
      var control = controlBox('inputHeight');
      var height = expected('inputHeight', 'light');
      var drawn = control && control.getBoundingClientRect().height;
      var borders = control && window.getComputedStyle(control).boxSizing === 'content-box' ? 2 : 0;
      x.test(!! control && control.style.height === height && Math.round(drawn) === parseFloat(height) + borders,
        'inputHeight draws a control box ' + height + ' high: ' + ( control && control.style.height ) + ', ' + drawn + ' drawn');
      x.test(!! control && control.innerText.trim() === view.CONTROL, 'the control box says ' + view.CONTROL);
      x.test(! controlBox('inputHorizontalPadding') && ! controlBox('inputBorderRadius') && ! controlBox('dropdownIcon') &&
        cell('inputHorizontalPadding', 'light') === expected('inputHorizontalPadding', 'light') &&
        cell('dropdownIcon', 'light') === expected('dropdownIcon', 'light'),
        'the other Controls tokens show their values, no box: ' + cell('dropdownIcon', 'light'));

      x.test(cell('space-4', 'dark') === view.SAME, "space-4's Dark cell says Same: " + cell('space-4', 'dark'));
      var darkShadow = foam.u2.CSSTokens.getAxiomsByClass(foam.u2.CSSToken).find(function(t) {
        return /^shadow/.test(t.name) && expected(t.name, 'dark') !== expected(t.name, 'light');
      });
      if ( darkShadow ) {
        x.test(cell(darkShadow.name, 'dark') === expected(darkShadow.name, 'dark'),
          darkShadow.name + ' shows its own Dark value');
      }

      var before = view.columns;
      theme.activeVariants = { color: 'dark' };
      x.test(await until(function() { return view.columns !== before; }), 'the page going dark remakes the columns');
      x.test(cell('backgroundDefault', 'light') === lightBg &&
        cell('backgroundDefault', 'dark') === darkBg,
        'with the page dark, the Light column still shows light values');
      theme.activeVariants = { color: 'light' };

      await tokenDAO.put(foam.core.theme.customisation.CSSTokenOverride.create({
        theme: 'test-theme', source: 'backgroundDefault', target: '#123456', variants: { dark: '#654321' }
      }, x));
      x.test(await until(function() { return cell('backgroundDefault', 'light') === '#123456' && cell('backgroundDefault', 'dark') === '#654321'; }),
        'after an override row is put, both columns show its values with no reload: ' + cell('backgroundDefault', 'light') + ' / ' + cell('backgroundDefault', 'dark'));

      var darkCell = root.querySelector('[data-token="backgroundDefault"] [data-column="dark"]');
      x.test(darkCell && darkCell.getAttribute('aria-label') === view.DARK, 'a cell names its column for screen readers');
      x.test(view.valueOf('backgroundDefault', 0) === view.valueOf('backgroundDefault', 0),
        'valueOf gives one slot per token and column');

      var blueStep = root.querySelector('[data-ramp="blue"] [data-token="blue400"]');
      x.test(!! blueStep, 'blue400 is a step of the blue ramp line');
      var white = root.querySelectorAll('[data-ramp="white"] [data-token]');
      x.test(white.length >= 1 && root.querySelector('[data-ramp="white"] [data-token="white"]'), 'white is a ramp of its own');

      x.test(!! root.querySelector('[data-token="backgroundBrand"] [data-form="$backgroundBrand$hover"]'),
        '$backgroundBrand$hover is drawn under backgroundBrand');
      x.test(root.querySelectorAll('[data-token="backgroundBrand"] [data-form]').length === foam.u2.ColorToken.create().forms().length &&
        !! root.querySelector('[data-token="backgroundBrand"] [data-form="$backgroundBrand$active$foreground"]'),
        'every form ColorToken derives is drawn, $backgroundBrand$active$foreground too');

      view.filter = 'brand';
      x.test(await until(function() { return ! shown('backgroundDefault'); }) && shown('backgroundBrand') && shown('textBrand'),
        'filter brand leaves backgroundBrand and textBrand, hides backgroundDefault');
      var spacing = root.querySelector('[data-group="' + view.SPACING + '"]');
      x.test(!! spacing && spacing.offsetParent === null, 'filter brand hides the Spacing group, which has no brand token');
      x.test(! shown('blue400'), 'filter brand hides the palette step blue400');
      view.filter = '$space-4';
      x.test(await until(function() { return shown('space-4'); }) && ! shown('backgroundBrand'),
        'the filter ignores a leading $: $space-4 shows space-4');
      view.filter = 'backgroundBrand$hover';
      x.test(await until(function() { return shown('backgroundBrand'); }) && ! shown('backgroundDefault'),
        'the filter finds a derived form: backgroundBrand$hover shows backgroundBrand');
      view.filter = 'backgroundDefault$disabled$foreground';
      x.test(await until(function() { return shown('backgroundDefault'); }) && ! shown('backgroundBrand'),
        'the filter finds a state foreground: backgroundDefault$disabled$foreground shows backgroundDefault');
      view.filter = 'BLUE4';
      x.test(await until(function() { return shown('blue400'); }), 'the filter ignores case: BLUE4 shows blue400');
      view.filter = '';

      view.remove();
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
      expectIn('dropdownIcon',      'Controls');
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
