/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.cmd',
  name: 'DAOS',
  extends: 'foam.core.reflow.cmd.Command',

  mixins: [ 'foam.mlang.Expressions' ],

  requires: [
    'foam.core.boot.CSpec',
    'foam.core.reflow.cmd.DAOListView'
  ],

  imports: [ 'AuthenticatedCSpecDAO as cSpecDAO', 'commandDAO' ],

  properties: [
    [ 'description', 'DAOs available' ],
    {
      class: 'Boolean',
      name: 'uploadAvailable',
      documentation: `
        True once the "upload" command is found. The list draws before that
        lookup answers, so it follows this property and Upload appears in the
        "..." menus when the answer arrives.
      `
    }
  ],

  methods: [
    function execute(opt_nameQuery) {
      this.commandDAO.find('upload').then( r => this.uploadAvailable = !! r );
      var dao  = this.cSpecDAO?.where(this.CSpec.SERVED_DAOS);
      if ( opt_nameQuery ) dao = dao?.where(
        this.OR(
          this.CONTAINS_IC(this.CSpec.NAME,     opt_nameQuery),
          this.CONTAINS_IC(this.CSpec.KEYWORDS, opt_nameQuery)
        ));
      this.out.tag('br');
      this.out.tag(this.DAOListView, { data: dao, uploadAvailable$: this.uploadAvailable$ });
    },

    function answer() {
      return 'Output intended for humans. LLMs should call this command instead: ask FROM cSpecDAO WHERE name CONTAINS DAO AND serve IS TRUE AND enabled IS TRUE COLUMNS name,description TO CSV';
    }
  ]
});
