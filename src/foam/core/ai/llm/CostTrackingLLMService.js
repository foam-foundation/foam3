/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm',
  name: 'CostTrackingLLMService',
  extends: 'foam.ai.llm.ProxyLLMService',

  documentation: `
    Decorator that records the tokens of every call, with its agentName
    and sessionId, as an LLMCost in llmCostDAO, the way PMLLMService hands its
    timings to pmLogger. Stack via CSpec decorators like LoggingLLMService.

    A dry run (options.dryRun) records the provider's estimate.
  `,

  javaImports: [
    'foam.ai.llm.LLMResponse',
    'foam.dao.DAO'
  ],

  methods: [
    {
      name: 'complete',
      javaCode: `
        LLMResponse response = getDelegate().complete(x, request);
        recordCost_(request.getOptions(), response);
        return response;
      `
    },
    {
      name: 'chat',
      javaCode: `
        LLMResponse response = getDelegate().chat(x, request);
        recordCost_(request.getOptions(), response);
        return response;
      `
    },
    {
      name: 'recordCost_',
      documentation: `Records the call's tokens. Runs in the service's own context, so the
        call's user needs no permission on llmCostDAO.`,
      args: 'foam.ai.llm.LLMOptions options, foam.ai.llm.LLMResponse response',
      javaCode: `
        DAO dao = (DAO) getX().get("llmCostDAO");
        if ( dao == null ) return;

        LLMCost cost = new LLMCost();
        cost.setLabel(options.getAgentName());
        cost.setSessionId(options.getSessionId());
        cost.setModel(response.getModel());
        cost.setDryRun(options.getDryRun());
        cost.setInputTokens(response.getInputTokens());
        cost.setCacheReadTokens(response.getCacheReadTokens());
        cost.setCacheWriteTokens(response.getCacheWriteTokens());
        cost.setOutputTokens(response.getOutputTokens());
        dao.put(cost);
      `
    }
  ]
});
