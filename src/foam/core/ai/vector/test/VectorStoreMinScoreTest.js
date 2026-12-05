/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.vector.test',
  name: 'VectorStoreMinScoreTest',
  extends: 'foam.core.test.Test',

  documentation: `
    VectorStoreDAO search with a CosineComparator minScore: a row below it never reaches
    the predicate, a score equal to it is kept, and the default keeps every row.
  `,

  javaImports: [
    'foam.ai.vector.CosineComparator',
    'foam.ai.vector.VectorEmbedding',
    'foam.ai.vector.VectorStoreDAO',
    'foam.dao.ArraySink',
    'foam.dao.DAO',
    'foam.dao.MDAO',
    'foam.mlang.predicate.AbstractPredicate',
    'java.util.ArrayList',
    'java.util.List'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        DAO store = new VectorStoreDAO.Builder(x).setDelegate(new MDAO(VectorEmbedding.getOwnClassInfo())).build();
        // against the query (1, 0) these 2-number rows score 1, 0.8, 0.5 and 0
        store.put(row("best",  1f,   0f));
        store.put(row("close", 0.8f, 0.6f));
        store.put(row("mid",   0.5f, 0.866f));
        store.put(row("far",   0f,   1f));

        // minScore: a row below it never reaches the predicate
        List<String> asked = new ArrayList<>();
        List<String> found = search(store, asked, 0.6f, 0, 0, "best", "close", "mid", "far");
        test(found.equals(List.of("best", "close")), "minScore 0.6 returns the rows scoring 1 and 0.8, got " + found);
        test(new java.util.HashSet<>(asked).equals(java.util.Set.of("best", "close")), "minScore 0.6 asks the predicate about those two rows only, got " + asked);
        asked.clear();
        search(store, asked, -1f, 0, 0, "best", "close", "mid", "far");
        test(asked.size() == 4, "The default minScore -1 asks about every row, got " + asked);

        // a score equal to minScore is kept; one below it is not
        found = search(store, new ArrayList<>(), 0f, 0, 0, "best", "close", "mid", "far");
        test(found.equals(List.of("best", "close", "mid", "far")), "minScore 0 keeps the row scoring exactly 0, got " + found);
        found = search(store, new ArrayList<>(), 0.0001f, 0, 0, "best", "close", "mid", "far");
        test(! found.contains("far"), "minScore 0.0001 leaves out the row scoring 0, got " + found);
      `
    },
    {
      name: 'row',
      documentation: 'A stored row whose id is id and whose vector is v.',
      type: 'foam.ai.vector.VectorEmbedding',
      args: 'String id, float... v',
      javaCode: `
        VectorEmbedding e = new VectorEmbedding();
        e.setId(id);
        e.setEmbeddingModel("fake");
        e.setVector(v);
        return e;
      `
    },
    {
      name: 'search',
      documentation: `The ids a search against (1, 0) returns, nearest first, among the rows named in keep.
        Every row the predicate is asked about is added to asked, in the order it is asked.`,
      type: 'java.util.List<String>',
      args: 'DAO store, List<String> asked, float minScore, long skip, long limit, String... keep',
      javaCode: `
        List<String> kept = List.of(keep);
        var predicate = new AbstractPredicate(getX()) {
          public boolean f(Object o) {
            String id = ((VectorEmbedding) o).getId();
            asked.add(id);
            return kept.contains(id);
          }
        };
        DAO dao = store.where(predicate)
          .orderBy(new CosineComparator.Builder(getX()).setQueryVector(new float[] { 1f, 0f }).setMinScore(minScore).build());
        if ( skip > 0 ) dao = dao.skip(skip);
        if ( limit > 0 ) dao = dao.limit(limit);
        return idsOf((ArraySink) dao.select(new ArraySink()));
      `
    },
    {
      name: 'idsOf',
      type: 'java.util.List<String>',
      args: 'ArraySink sink',
      javaCode: `
        List<String> out = new ArrayList<>();
        for ( Object o : sink.getArray() ) out.add(((VectorEmbedding) o).getId());
        return out;
      `
    }
  ]
});
