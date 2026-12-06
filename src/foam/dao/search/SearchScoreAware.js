/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.INTERFACE({
  package: 'foam.dao.search',
  name: 'SearchScoreAware',

  documentation: `
    A model whose rows a ranked search can return. Only models that implement it
    can be ranked: a ranked search, such as VectorStoreDAO's, returns its hits
    best first and sets searchScore on each one, and a ranked search over any
    other model is rejected. A score only compares with other scores of the same
    query and the same search: a cosine similarity and a BM25 score are on
    different scales.
  `,

  properties: [
    {
      class: 'Float',
      name: 'searchScore',
      documentation: `How well this row matched the search that returned it, higher is
        better. Set on the copy a search returns; never journaled.`,
      storageTransient: true,
      // A scored copy still equals the stored row, so it never looks like a change.
      javaCompare: 'return 0;',
      visibility: 'RO'
    }
  ]
});
