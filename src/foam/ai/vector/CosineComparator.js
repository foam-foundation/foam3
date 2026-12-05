/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.ai.vector',
  name: 'CosineComparator',
  implements: ['foam.mlang.order.Comparator'],

  javaImports: [
    'foam.ai.vector.VectorEmbedding'
  ],

  documentation: `
    Orders VectorEmbeddings by similarity to queryVector, most similar first.
    VectorStoreDAO recognises it in orderBy and answers from its index; compare()
    is used only when some other DAO sorts the rows itself.
  `,

  properties: [
    {
      class: 'foam.lang.FloatArray',
      name: 'queryVector'
    },
    {
      class: 'Float',
      name: 'minScore',
      value: -Infinity,
      javaValue: 'Float.NEGATIVE_INFINITY',
      documentation: `The lowest score a row needs to be returned. VectorStoreDAO leaves out
        every row below it before ranking and before the predicate sees any, so a search for
        10 rows among a million asks the predicate about only the rows close to the query.
        The default, negative infinity, keeps every row, whatever its score.`
    },
    {
      class: 'String',
      name: 'embeddingModel',
      documentation: `Model that produced queryVector. VectorStoreDAO then scans
        only that model's vectors; vectors from different models are never
        comparable. When empty, every model with the query's dimension count is
        scanned and the caller's predicate decides.`
    }
  ],

  methods: [
    {
      // dot product against queryVector (cosine similarity for unit-normalized vectors).
      // compare() is the only caller, with offset=0, dim=v.length; VectorIndex scores through
      // its Quantizer instead.
      name: 'score',
      type: 'Float',
      args: 'float[] flat, int offset, int dim',
      code: function(flat, offset, dim) {
        var q = this.queryVector, s = 0;
        for ( var i = 0; i < dim; i++ ) s += q[i] * flat[offset + i];
        return s;
      },
      javaCode: `
        float[] q = getQueryVector();
        float   s = 0f;
        for ( int i = 0; i < dim; i++ ) s += q[i] * flat[offset + i];
        return s;
      `
    },
    {
      name: 'compare',
      documentation: `o1 and o2 must be VectorEmbedding instances. Args are typed Any to satisfy the
        Comparator interface. Rows are read through floats(), so a row that holds only its packed
        vector sorts like one that holds floats.`,
      type: 'Integer',
      args: 'Any o1, Any o2',
      code: function(o1, o2) {
        var v1 = o1.floats(), v2 = o2.floats();
        var s1 = this.score(v1, 0, v1.length), s2 = this.score(v2, 0, v2.length);
        return s2 > s1 ? 1 : s2 < s1 ? -1 : 0; // descending
      },
      javaCode: `
        float[] v1 = ((VectorEmbedding) o1).floats();
        float[] v2 = ((VectorEmbedding) o2).floats();
        float s1 = score(v1, 0, v1.length);
        float s2 = score(v2, 0, v2.length);
        return Float.compare(s2, s1); // descending
      `
    },
    {
      name: 'toString',
      code: function() {
        var v = this.queryVector;
        return 'CosineComparator(' + (v ? v.join(',') : '') + ')';
      },
      javaCode: `
        float[] v = getQueryVector();
        if ( v == null || v.length == 0 ) return "CosineComparator()";
        java.lang.StringBuilder sb = new java.lang.StringBuilder("CosineComparator(");
        for ( int i = 0; i < v.length; i++ ) {
          if ( i > 0 ) sb.append(',');
          sb.append(v[i]);
        }
        return sb.append(')').toString();
      `
    },
    {
      name: 'createStatement',
      type: 'String',
      code:     function()  { return ''; },
      javaCode: 'return "";'
    },
    {
      name: 'prepareStatement',
      type: 'Void',
      javaThrows: ['java.sql.SQLException'],
      args: 'foam.dao.jdbc.IndexedPreparedStatement stmt',
      code:     function() {},
      javaCode: '// not SQL-backed'
    }
  ]
});
