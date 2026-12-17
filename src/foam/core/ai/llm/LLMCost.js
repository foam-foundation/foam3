/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm',
  name: 'LLMCost',

  documentation: `
    The tokens of the LLM calls made so far under one label, as
    CostTrackingLLMService totals them in llmCostDAO. Providers bill new
    input, input read from their prompt cache, input written to it, and
    output at different rates, so they are totalled apart. Dry runs are
    estimates, kept apart from real calls with the same label.
  `,

  ids: [ 'label', 'dryRun' ],

  tableColumns: [ 'label', 'dryRun', 'calls', 'inputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'outputTokens' ],

  properties: [
    {
      class: 'String',
      name: 'label',
      documentation: 'The agentName of the calls, such as a dataset generator\'s costLabel.'
    },
    {
      class: 'Boolean',
      name: 'dryRun',
      documentation: 'True for the estimates of dry runs, where outputTokens is at most what the calls would return.'
    },
    {
      class: 'Long',
      name: 'calls'
    },
    {
      class: 'Long',
      name: 'inputTokens'
    },
    {
      class: 'Long',
      name: 'cacheReadTokens'
    },
    {
      class: 'Long',
      name: 'cacheWriteTokens'
    },
    {
      class: 'Long',
      name: 'outputTokens'
    }
  ],

  methods: [
    {
      name: 'accumulate',
      documentation: 'Adds one call and the tokens of its response.',
      args: 'foam.ai.llm.LLMResponse response',
      javaCode: `
        setCalls(getCalls() + 1);
        setInputTokens(getInputTokens() + response.getInputTokens());
        setCacheReadTokens(getCacheReadTokens() + response.getCacheReadTokens());
        setCacheWriteTokens(getCacheWriteTokens() + response.getCacheWriteTokens());
        setOutputTokens(getOutputTokens() + response.getOutputTokens());
      `
    }
  ]
});
