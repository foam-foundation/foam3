/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.dataset.test',
  name: 'GeneratorCostTest',
  extends: 'foam.core.test.Test',

  documentation: `A dataset generator writes a summary of the calls recorded
    under its costLabel in llmCostDAO while its job ran to the job's output.`,

  javaImports: [
    'foam.core.ai.dataset.AlpacaSample',
    'foam.core.ai.dataset.FileCrawler',
    'foam.core.ai.llm.CostTrackingLLMService',
    'foam.core.ai.llm.LLMCost',
    'foam.core.ai.llm.test.FixedLLMService',
    'foam.core.job.BatchJob',
    'foam.dao.DAO',
    'foam.dao.EasyDAO',
    'foam.dao.JournalType',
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

        // Built like llmCostDAO's CSpec, which numbers the records and sets created.
        DAO costs = new EasyDAO.Builder(x)
          .setOf(LLMCost.getOwnClassInfo())
          .setSeqNo(true)
          .setJournalType(JournalType.NO_JOURNAL)
          .setAuthorize(false)
          .setRuler(false)
          .build();
        X y = x.put("llmCostDAO", costs)
               .put("datasetDAO", new MDAO(AlpacaSample.getOwnClassInfo()));

        CostTrackingLLMService tracker = new CostTrackingLLMService(y);
        tracker.setDelegate(new FixedLLMService());
        y = y.put("llmService", tracker);

        FileCrawler crawler = new FileCrawler(y);
        crawler.setSourcePaths(new String[] { dir.toString() });

        // Each FixedLLMService reply: 10 new input, 5 cache read, 3 cache write, 20 output tokens.
        String cost = "LLM usage of test during this job: 3 calls, 30 input tokens, 15 cache read, 9 cache write, 60 output tokens.";
        expect(runOnce(y, generator(y, crawler, "test", false)).getOutput(), cost, "the job's output has the run's totals");

        // A call in the same millisecond as the next run's start would count for that run too.
        try { Thread.sleep(5); } catch ( InterruptedException e ) { }
        expect(runOnce(y, generator(y, crawler, "test", false)).getOutput(), cost,
          "a second run under the same label adds up only its own calls");

        expect(runOnce(y, generator(y, crawler, "test", true)).getOutput(),
          "LLM usage of test during this job (dry run, estimate): 3 calls, 30 input tokens, 15 cache read, 9 cache write, at most 60 output tokens.",
          "a dry run's totals are marked as an estimate, apart from real calls");

        expect(runOnce(y.put("llmService", new FixedLLMService()), generator(y, crawler, "untracked", false)).getOutput(),
          "No LLM usage of untracked recorded during this job. If the job made calls, add CostTrackingLLMService to the llmService stack to track them.",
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
