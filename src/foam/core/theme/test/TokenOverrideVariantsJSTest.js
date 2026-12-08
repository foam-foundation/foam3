/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.theme.test',
  name: 'TokenOverrideVariantsJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `
    CSSTokenOverrideService.variantsOf(tokenName) names the variant keys that the cached override rows (the live
    theme's and the theme-less ones) give a token, each once, so a screen can offer a switch for a variant that only
    an override row defines.
  `,

  methods: [
    async function runTest(x) {
      var tokenDAO = foam.dao.EasyDAO.create({
        of: foam.core.theme.customisation.CSSTokenOverride,
        daoType: 'MDAO'
      });
      var theme = foam.core.theme.Theme.create({ id: 'test-theme', activeVariants: {} }, x);
      x = x.createSubContext({ cssTokenOverrideDAO: tokenDAO, theme: theme });
      var service = foam.core.theme.customisation.CSSTokenOverrideService.create({}, x);
      await service.initLatch;
      // reload is a merged listener fired by the DAO's on.put, so give it a tick.
      // Polls for a state, up to 4 seconds; never a fixed wait.
      var until = async function(f) {
        for ( var i = 0 ; i < 40 && ! f() ; i++ ) await new Promise(function(r) { setTimeout(r, 100); });
        return f();
      };

      x.test(typeof service.variantsOf === 'function', 'the service has variantsOf');
      if ( typeof service.variantsOf !== 'function' ) return;
      x.test(service.variantsOf('inputHeight').length === 0, 'no rows: no variants');

      await tokenDAO.put(foam.core.theme.customisation.CSSTokenOverride.create({
        theme: 'test-theme', source: 'inputHeight', target: '34px', variants: { compact: '28px' }
      }, x));
      await tokenDAO.put(foam.core.theme.customisation.CSSTokenOverride.create({
        theme: '', source: 'inputHeight', variants: { compact: '26px', dark: '30px' }
      }, x));
      await tokenDAO.put(foam.core.theme.customisation.CSSTokenOverride.create({
        theme: 'other-theme', source: 'inputHeight', variants: { roomy: '40px' }
      }, x));
      await until(function() { return service.variantsOf('inputHeight').length === 2; });

      var v = service.variantsOf('inputHeight');
      x.test(v.length === 2 && v.indexOf('compact') !== -1 && v.indexOf('dark') !== -1,
        'the live theme and theme-less rows give compact and dark, each once; another theme is left out: ' + v.join(','));
      x.test(service.variantsOf('space-4').length === 0, 'a token with no rows has no variants');
    }
  ]
});
