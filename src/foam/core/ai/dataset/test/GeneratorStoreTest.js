/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.dataset.test',
  name: 'GeneratorStoreTest',
  extends: 'foam.core.test.Test',

  documentation: `A sample rejected by datasetDAO, such as a near-duplicate, is skipped:
    the response's other samples are still stored and counted.`,

  javaImports: [
    'foam.core.ai.dataset.AlpacaSample',
    'foam.dao.DAO',
    'foam.dao.MDAO',
    'foam.lang.FObject',
    'foam.lang.X',
    'foam.mlang.sink.Count'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        // Rejects the second sample, as the duplicate rule does.
        DAO dao = new MDAO(AlpacaSample.getOwnClassInfo()) {
          public FObject put_(X x, FObject obj) {
            if ( "second".equals(((AlpacaSample) obj).getInstruction()) )
              throw new RuntimeException("Duplicate sample");
            return super.put_(x, obj);
          }
        };

        String json = "{\\"samples\\":["
          + "{\\"instruction\\":\\"first\\",\\"input\\":\\"\\",\\"output\\":\\"{ a: 1 }\\"},"
          + "{\\"instruction\\":\\"second\\",\\"input\\":\\"\\",\\"output\\":\\"{ b: 2 }\\"},"
          + "{\\"instruction\\":\\"third\\",\\"input\\":\\"\\",\\"output\\":\\"{ c: 3 }\\"}"
          + "]}";

        int stored = new ParagraphDatasetGenerator(x).parseAndStore_(x, json, "a.md", "docs", dao);

        expect(stored, 2, "the two accepted samples are counted");
        expect(((Count) dao.select(new Count())).getValue(), 2L, "the sample after the rejected one is stored too");
      `
    }
  ]
});
