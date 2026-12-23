/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao.search',
  name: 'CorpusRefinement',
  refines: 'foam.dao.search.Corpus',

  methods: [
    function buildJavaClass(cls) {
      // Before classInfo_ (order 2), which adds it, so it is set by then.
      cls.field({
        name: 'CORPUS',
        visibility: 'public',
        static: true,
        final: true,
        type: 'foam.dao.search.Corpus',
        initializer: this.asJavaValue() + ';',
        order: 1
      });
      cls.getField('classInfo_').addAxiom('CORPUS');
    }
  ]
});
