/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm.test',
  name: 'CostTrackingLLMServiceTest',
  extends: 'foam.core.test.Test',

  documentation: `CostTrackingLLMService totals the tokens of each response by
    agentName in llmCostDAO, dry runs apart from real calls; a provider
    answers a dry run with an estimate, without sending it.`,

  javaImports: [
    'foam.ai.llm.ChatMessage',
    'foam.ai.llm.ChatRequest',
    'foam.ai.llm.CompletionRequest',
    'foam.ai.llm.LLMOptions',
    'foam.ai.llm.LLMResponse',
    'foam.core.ai.llm.CostTrackingLLMService',
    'foam.core.ai.llm.LLMCost',
    'foam.core.ai.llm.provider.OllamaLLMService',
    'foam.dao.DAO',
    'foam.dao.MDAO',
    'foam.lang.X',
    'foam.util.SafetyUtil'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        DAO costs = new MDAO(LLMCost.getOwnClassInfo());
        X   y     = x.put("llmCostDAO", costs);

        FixedLLMService        provider = new FixedLLMService();
        CostTrackingLLMService tracker  = new CostTrackingLLMService(y);
        tracker.setDelegate(provider);

        LLMResponse response = tracker.complete(x, completion(false));
        tracker.chat(x, chat(false));

        expect(response.getContent(), "reply", "the tracker returns the provider's reply");
        expect(provider.getCalls(), 2, "calls reach the provider");
        expect(totals(costs, "test", false), "2 20 10 6 40",
          "each response adds its new input, cache read, cache write and output tokens");

        tracker.complete(x, completion(true));
        expect(totals(costs, "test", true), "1 10 5 3 20", "a dry run is totalled apart from real calls");
        expect(totals(costs, "test", false), "2 20 10 6 40", "real calls keep their totals");
        test(costs.find(key("other", false)) == null, "another agentName has no record");

        // A provider answers a dry run itself, with an estimate, and sends nothing.
        response = new OllamaLLMService().complete(x, completion(true));
        test(SafetyUtil.isEmpty(response.getContent()), "a dry run's response has no content");
        test(response.getInputTokens() > 0, "a dry run estimates the input tokens, actual: " + response.getInputTokens());
        expect(response.getOutputTokens(), 100, "a dry run's output is at most maxTokens");
      `
    },
    {
      name: 'key',
      type: 'foam.core.ai.llm.LLMCost',
      args: 'String label, boolean dryRun',
      javaCode: `
        LLMCost key = new LLMCost();
        key.setLabel(label);
        key.setDryRun(dryRun);
        return key;
      `
    },
    {
      name: 'totals',
      documentation: 'The record for label as "calls input cacheRead cacheWrite output", or null if there is none.',
      type: 'String',
      args: 'DAO costs, String label, boolean dryRun',
      javaCode: `
        LLMCost cost = (LLMCost) costs.find(key(label, dryRun));
        return cost == null ? null : cost.getCalls() + " " + cost.getInputTokens() + " " +
          cost.getCacheReadTokens() + " " + cost.getCacheWriteTokens() + " " + cost.getOutputTokens();
      `
    },
    {
      name: 'completion',
      type: 'foam.ai.llm.CompletionRequest',
      args: 'boolean dryRun',
      javaCode: `
        CompletionRequest request = new CompletionRequest();
        request.setOptions(options(dryRun));
        request.setPrompt("1234");
        return request;
      `
    },
    {
      name: 'chat',
      type: 'foam.ai.llm.ChatRequest',
      args: 'boolean dryRun',
      javaCode: `
        ChatMessage message = new ChatMessage();
        message.setContent("1234");

        ChatRequest request = new ChatRequest();
        request.setOptions(options(dryRun));
        request.setMessages(new ChatMessage[] { message });
        return request;
      `
    },
    {
      name: 'options',
      documentation: 'A request\'s options must be set in Java: LLMRequest.options has only a JS factory.',
      type: 'foam.ai.llm.LLMOptions',
      args: 'boolean dryRun',
      javaCode: `
        LLMOptions options = new LLMOptions();
        options.setSystemPrompt("12345678");
        options.setMaxTokens(100);
        options.setDryRun(dryRun);
        options.setAgentName("test");
        return options;
      `
    }
  ]
});
