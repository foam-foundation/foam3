/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao.search',
  name: 'CorpusModelRefinement',
  refines: 'foam.lang.Model',

  properties: [
    {
      name: 'corpus',
      postSet: function(_, cs) {
        this.axioms_.push(foam.dao.search.Corpus.create({ columns: cs }));
      }
    }
  ]
});
