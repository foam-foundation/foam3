/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.theme.test',
  name: 'TokenColumnsJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `
    The contract DesignTokensView's light and dark columns rest on: a sub-context whose theme is a copy of the live
    theme, with only activeVariants.color changed, resolves every token for that colour while the live theme stays
    as it is. Both lookups (foam.CSS.getTokenValue and CSSTokenOverrideService.getTokenValue) read ctx.theme on every
    call, so the copy gets dark values that name other tokens, override rows of the live theme's id, and a
    ColorToken's derived forms. A token added by a refinement of foam.u2.CSSTokens is one of its axioms.
  `,

  methods: [
    async function runTest(x) {
      var tokenDAO = foam.dao.EasyDAO.create({
        of: foam.core.theme.customisation.CSSTokenOverride,
        daoType: 'MDAO'
      });
      var theme = foam.core.theme.Theme.create({ id: 'test-theme', activeVariants: { color: 'light' } }, x);
      x = x.createSubContext({ cssTokenOverrideDAO: tokenDAO, theme: theme });
      var service = foam.core.theme.customisation.CSSTokenOverrideService.create({}, x);
      x = x.createSubContext({ cssTokenOverrideService: service });
      await service.initLatch;

      var column = function(color) {
        var copy = theme.clone(x);
        copy.activeVariants = Object.assign({}, theme.activeVariants, { color: color });
        return x.createSubContext({ theme: copy });
      };
      var lightX = column('light');
      var darkX  = column('dark');
      var val = function(name, ctx) { return foam.CSS.returnTokenValue('$' + name, foam.u2.CSSTokens, ctx); };
      // The next cacheUpdated of the service: its reload after a put. Capped, so a missing reload fails the check.
      var reloaded = function() {
        return new Promise(function(res) {
          var s = service.cacheUpdated.sub(function() { s.detach(); res(true); });
          setTimeout(function() { s.detach(); res(false); }, 5000);
        });
      };

      x.test(val('backgroundBrand', darkX) === val('primary300', darkX),
        'dark copy: backgroundBrand resolves through the token it names (primary300): ' + val('backgroundBrand', darkX));
      x.test(val('backgroundBrand', darkX) !== val('backgroundBrand', lightX),
        'the dark and light copies give backgroundBrand different values');
      x.test(theme.activeVariants.color === 'light', 'making the copies leaves the live theme light');

      var reload = reloaded();
      await tokenDAO.put(foam.core.theme.customisation.CSSTokenOverride.create({
        theme: 'test-theme', source: 'backgroundDefault', target: '#123456', variants: { dark: '#654321' }
      }, x));
      x.test(await reload, 'the service reloads after the put');
      x.test(val('backgroundDefault', lightX) === '#123456', "light copy: the live theme's override row applies");
      x.test(val('backgroundDefault', darkX) === '#654321', "dark copy: the row's dark entry applies");

      var hoverDark = val('backgroundBrand$hover', darkX);
      x.test(hoverDark && hoverDark.indexOf('$') === -1, 'dark copy: the $hover form resolves: ' + hoverDark);
      x.test(hoverDark !== val('backgroundBrand$hover', lightX), 'the $hover form differs between the copies');

      foam.CLASS({
        package: 'foam.core.theme.test',
        name: 'TokenColumnsProofRefinement',
        refines: 'foam.u2.CSSTokens',
        cssTokens: [ { name: 'fc1ProofToken', value: '1px' } ]
      });
      x.test(foam.u2.CSSTokens.getAxiomsByClass(foam.u2.CSSToken).some(function(t) { return t.name === 'fc1ProofToken'; }),
        'a token added by a refinement of foam.u2.CSSTokens is one of its axioms');
    }
  ]
});
