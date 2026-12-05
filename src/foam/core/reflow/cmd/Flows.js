/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.cmd',
  name: 'Flows',
  extends: 'foam.core.reflow.cmd.Command',

  mixins: [ 'foam.mlang.Expressions' ],

  requires: [
    'foam.core.reflow.Flow',
    'foam.core.reflow.FlowDocumentGroupingList'
  ],

  imports: [ 'flowDAO?' ],

  properties: [
    [ 'description', 'Flows available to load' ]
  ],

  methods: [
    function execute(q) {
      if ( ! this.flowDAO ) return;
      var dao = this.flowDAO;
      // "flows test" keeps flows with "test" anywhere in their name, category,
      // status or description, ignoring case.
      if ( q ) dao = dao.where(this.OR(
        this.CONTAINS_IC(this.Flow.NAME,        q),
        this.CONTAINS_IC(this.Flow.CATEGORY,    q),
        this.CONTAINS_IC(this.Flow.STATUS,      q),
        this.CONTAINS_IC(this.Flow.DESCRIPTION, q)
      ));
      this.out.tag(this.FlowDocumentGroupingList, {
        data:             dao,
        groupExpr:            this.Flow.CATEGORY,
        hideKnowledgeKeyword: false,
        showEmptyMessage:     true
      });
    },

    function answer() {
      return 'Output intended for humans. LLMs should call this command instead: ask FROM flowDAO COLUMNS name,category,status,description TO JSON';
    }
  ]
});
