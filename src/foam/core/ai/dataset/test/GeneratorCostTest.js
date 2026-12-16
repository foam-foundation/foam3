/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.dataset.test',
  name: 'GeneratorCostTest',
  extends: 'foam.core.test.Test',

  documentation: `A dataset generator writes the cost of its run, as
    CostTrackingLLMService totals it in llmCostDAO, to the job's output when
    the run is complete. Each run starts from zero.`,

  javaImports: [
    'foam.core.ai.dataset.AlpacaSample',
    'foam.core.ai.dataset.FileCrawler',
    'foam.core.ai.llm.CostTrackingLLMService',
    'foam.core.ai.llm.LLMCost',
    'foam.core.ai.llm.test.FixedLLMService',
    'foam.core.job.BatchJob',
    'foam.dao.MDAO',
    'foam.lang.X',
    'java.nio.file.Files',
    'java.nio.file.Path'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        // Three paragraphs long enough to prompt with, in two files.
        Path dir;
        try {
          dir = Files.createTempDirectory("generator-cost-test");
          Files.writeString(dir.resolve("a.md"), "alpha ".repeat(20) + "\\n\\n" + "beta ".repeat(20));
          Files.writeString(dir.resolve("b.md"), "gamma ".repeat(20));
        } catch ( java.io.IOException e ) {
          throw new RuntimeException(e);
        }

        X y = x.put("llmCostDAO", new MDAO(LLMCost.getOwnClassInfo()))
               .put("datasetDAO", new MDAO(AlpacaSample.getOwnClassInfo()));

        CostTrackingLLMService tracker = new CostTrackingLLMService(y);
        tracker.setDelegate(new FixedLLMService());
        y = y.put("llmService", tracker);

        FileCrawler crawler = new FileCrawler(y);
        crawler.setSourcePaths(new String[] { dir.toString() });

        ParagraphDatasetGenerator gen = new ParagraphDatasetGenerator(y);
        gen.setCrawler(crawler);
        gen.setCostLabel("test");

        // Each FixedLLMService reply: 10 new input, 5 cache read, 3 cache write, 20 output tokens.
        String cost = "Cost of test: 3 calls, 30 input tokens, 15 cache read, 9 cache write, 60 output tokens.";
        expect(runOnce(y, gen).getOutput(), cost, "the job's output has the run's totals");
        expect(runOnce(y, gen).getOutput(), cost, "a second run starts from zero");

        gen.setDryRun(true);
        expect(runOnce(y, gen).getOutput(),
          "Cost of test (dry run, estimate): 3 calls, 30 input tokens, 15 cache read, 9 cache write, at most 60 output tokens.",
          "a dry run's totals are marked as an estimate");

        gen.setCostLabel("untracked");
        expect(runOnce(y.put("llmService", new FixedLLMService()), gen).getOutput(),
          "No cost of untracked: add CostTrackingLLMService to the llmService stack to track it.",
          "without the tracker, the job's output says how to track the cost");
      `
    },
    {
      name: 'runOnce',
      documentation: 'Drives the generator the way BatchJob does, and returns the job it reported to.',
      type: 'foam.core.job.BatchJob',
      args: 'X x, ParagraphDatasetGenerator gen',
      javaCode: `
        BatchJob job = new BatchJob();
        for ( Object item : gen.collectBatches(x) ) gen.processBatch(x, (String) item);
        gen.completeBatches(x, job);
        return job;
      `
    }
  ]
});
