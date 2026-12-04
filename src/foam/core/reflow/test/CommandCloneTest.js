/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.test',
  name: 'CommandCloneTest',
  extends: 'foam.core.test.JSTest',

  documentation: `The Console clones a command on every call, so a clone must
    share the command's parser rather than deep-copy it.`,

  requires: [
    'foam.core.reflow.cmd.DAO',
    'foam.core.reflow.cmd.DAOCreate',
    'foam.core.reflow.cmd.From'
  ],

  methods: [
    function runTest(x) {
      var dao = this.DAO.create({ id: 'dao' }, x);
      var p   = dao.parser;
      var c   = dao.clone(x);
      x.test(p, 'the dao command builds its parser from parserClass');
      x.test(c.parser === p, 'a clone of the dao command shares its parser');
      x.test(c.id === 'dao', 'a clone keeps the command\'s other properties');

      var from = this.From.create({ id: 'from' }, x);
      var fp   = from.parser;
      x.test(from.clone(x).parser === fp, 'a clone of a command that overrides parser shares it too');

      var create = this.DAOCreate.create({ id: 'create' }, x.createSubContext({ scope: {} }));
      var cp     = create.parser;
      x.test(create.clone(x).parser === cp, 'a clone of the create command shares its parser');
    }
  ]
});
