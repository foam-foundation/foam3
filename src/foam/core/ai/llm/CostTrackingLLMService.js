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
    Decorator that totals the tokens of every call by its agentName, in an
    LLMCost record of llmCostDAO, the way PMLLMService hands its timings to
    pmLogger. Stack via CSpec decorators like LoggingLLMService.

    A dry run (options.dryRun) adds the provider's estimate, to a record of
    its own.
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
        accumulateCost_(request.getOptions(), response);
        return response;
      `
    },
    {
      name: 'chat',
      javaCode: `
        LLMResponse response = getDelegate().chat(x, request);
        accumulateCost_(request.getOptions(), response);
        return response;
      `
    },
    {
      name: 'accumulateCost_',
      documentation: `Adds the response to its record. Runs in the service's own context, so
        the call's user needs no permission on llmCostDAO.`,
      args: 'foam.ai.llm.LLMOptions options, foam.ai.llm.LLMResponse response',
      synchronized: true,
      javaCode: `
        DAO dao = (DAO) getX().get("llmCostDAO");
        if ( dao == null ) return;

        LLMCost key = new LLMCost();
        key.setLabel(options.getAgentName());
        key.setDryRun(options.getDryRun());

        LLMCost cost = (LLMCost) dao.find(key);
        cost = cost == null ? key : (LLMCost) cost.fclone();
        cost.accumulate(response);
        dao.put(cost);
      `
    }
  ]
});
