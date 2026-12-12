/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.auth.test',
  name: 'EmailVerificationCodeTest',
  extends: 'foam.core.test.Test',

  javaImports: [
    'foam.core.auth.email.ServerEmailVerificationService'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        ServerEmailVerificationService service = new ServerEmailVerificationService();
        boolean[] seen      = new boolean[10];
        boolean   allValid  = true;

        for ( int i = 0 ; i < 2000 ; i++ ) {
          String code = service.generateCode();
          if ( ! code.matches("[0-9]{6}") ) allValid = false;
          for ( char c : code.toCharArray() ) {
            if ( c >= '0' && c <= '9' ) seen[c - '0'] = true;
          }
        }

        test(allValid, "every code is six digits");
        for ( int d = 0 ; d < 10 ; d++ ) {
          test(seen[d], "digit " + d + " appears in 2000 codes");
        }
      `
    }
  ]
});
