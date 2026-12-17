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
    the run is complete. Each run has a label of its own, which a resumed run
    keeps.`,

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

        // Each FixedLLMService reply: 10 new input, 5 cache read, 3 cache write, 20 output tokens.
        ParagraphDatasetGenerator gen = generator(y, crawler, "test", false);
        expect(runOnce(y, gen).getOutput(),
          "Cost of " + gen.getRunCostLabel() + ": 3 calls, 30 input tokens, 15 cache read, 9 cache write, 60 output tokens.",
          "the job's output has the run's totals");
        test(gen.getRunCostLabel().startsWith("test "), "the run's label is costLabel and the time, actual: " + gen.getRunCostLabel());

        String label = gen.getRunCostLabel();
        expect(runOnce(y, gen).getOutput(),
          "Cost of " + label + ": 6 calls, 60 input tokens, 30 cache read, 18 cache write, 120 output tokens.",
          "a resumed run keeps its label and adds to its total");

        gen = generator(y, crawler, "test", true);
        expect(runOnce(y, gen).getOutput(),
          "Cost of " + gen.getRunCostLabel() + " (dry run, estimate): 3 calls, 30 input tokens, 15 cache read, 9 cache write, at most 60 output tokens.",
          "a dry run's totals are marked as an estimate");

        // A label of its own: runs started in the same second share one.
        gen = generator(y, crawler, "untracked", false);
        expect(runOnce(y.put("llmService", new FixedLLMService()), gen).getOutput(),
          "No cost of " + gen.getRunCostLabel() + ": add CostTrackingLLMService to the llmService stack to track it.",
          "without the tracker, the job's output says how to track the cost");
      `
    },
    {
      name: 'generator',
      documentation: 'A new generator, as each run of a script creates one.',
      type: 'ParagraphDatasetGenerator',
      args: 'X x, FileCrawler crawler, String costLabel, boolean dryRun',
      javaCode: `
        ParagraphDatasetGenerator gen = new ParagraphDatasetGenerator(x);
        gen.setCrawler(crawler);
        gen.setCostLabel(costLabel);
        gen.setDryRun(dryRun);
        return gen;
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
