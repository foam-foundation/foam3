/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm',
  name: 'LLMCost',

  implements: [ 'foam.core.auth.CreatedAware' ],

  documentation: `
    The tokens of one LLM call, as CostTrackingLLMService records them in
    llmCostDAO. Providers bill new input, input read from their prompt
    cache, input written to it, and output at different rates, so they are
    kept apart. A dry run's tokens are an estimate.
  `,

  tableColumns: [ 'created', 'label', 'model', 'inputTokens', 'cacheReadTokens', 'cacheWriteTokens', 'outputTokens' ],

  properties: [
    {
      class: 'Long',
      name: 'id'
    },
    {
      class: 'DateTime',
      name: 'created',
      documentation: 'When the call was recorded. Set by llmCostDAO.'
    },
    {
      class: 'String',
      name: 'label',
      documentation: 'The agentName of the call, such as a dataset generator\'s costLabel.'
    },
    {
      class: 'String',
      name: 'sessionId',
      documentation: 'The sessionId of the call, such as the id of the job that made it.'
    },
    {
      class: 'String',
      name: 'model',
      documentation: 'The model that answered the call, or, for a dry run, the model the estimate is for.',
      dependsOnPropertiesWithNames: [ 'dryRun' ],
      tableCellFormatter: function(value, obj) {
        this.add(obj.dryRun ? 'dry run: ' + value : value);
      }
    },
    {
      class: 'Boolean',
      name: 'dryRun',
      documentation: 'True for a dry run, where outputTokens is at most what the call would return.'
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
  ]
});
