/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm.test',
  name: 'CostTrackingLLMServiceTest',
  extends: 'foam.core.test.Test',

  documentation: `CostTrackingLLMService records the tokens of each response
    as an LLMCost in llmCostDAO, with its agentName and sessionId, and marked
    when a dry run; a provider answers a dry run with an estimate, without sending it.`,

  javaImports: [
    'foam.ai.llm.ChatMessage',
    'foam.ai.llm.ChatRequest',
    'foam.ai.llm.CompletionRequest',
    'foam.ai.llm.LLMOptions',
    'foam.ai.llm.LLMResponse',
    'foam.core.ai.llm.CostTrackingLLMService',
    'foam.core.ai.llm.LLMCost',
    'foam.core.ai.llm.provider.OllamaLLMService',
    'foam.dao.ArraySink',
    'foam.dao.DAO',
    'foam.dao.EasyDAO',
    'foam.dao.JournalType',
    'foam.lang.X',
    'foam.util.SafetyUtil',
    'java.util.List'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        // Built like llmCostDAO's CSpec, which numbers the records and sets created.
        DAO costs = new EasyDAO.Builder(x)
          .setOf(LLMCost.getOwnClassInfo())
          .setSeqNo(true)
          .setJournalType(JournalType.NO_JOURNAL)
          .setAuthorize(false)
          .setRuler(false)
          .build();
        X y = x.put("llmCostDAO", costs);

        FixedLLMService        provider = new FixedLLMService();
        CostTrackingLLMService tracker  = new CostTrackingLLMService(y);
        tracker.setDelegate(provider);

        LLMResponse response = tracker.complete(x, completion(false));
        tracker.chat(x, chat(false));
        tracker.complete(x, completion(true));

        expect(response.getContent(), "reply", "the tracker returns the provider's reply");
        expect(provider.getCalls(), 3, "calls reach the provider");

        List records = ((ArraySink) costs.select(new ArraySink())).getArray();
        expect(records.size(), 3, "one record per call");

        LLMCost first = (LLMCost) records.get(0);
        expect(first.getLabel(), "test", "a record is labelled by the call's agentName");
        expect(first.getSessionId(), "session", "a record has the call's sessionId");
        expect(first.getModel(), "fixed", "a record has the model that answered");
        test(! first.getDryRun(), "a real call's record is not a dry run");
        test(first.getCreated() != null, "a record has the time it was made");
        expect(first.getInputTokens() + " " + first.getCacheReadTokens() + " " + first.getCacheWriteTokens() + " " + first.getOutputTokens(),
          "10 5 3 20", "a record has the response's new input, cache read, cache write and output tokens");
        test(((LLMCost) records.get(2)).getDryRun(), "a dry run's record is marked as one");

        // A provider answers a dry run itself, with an estimate, and sends nothing.
        response = new OllamaLLMService().complete(x, completion(true));
        test(SafetyUtil.isEmpty(response.getContent()), "a dry run's response has no content");
        test(response.getInputTokens() > 0, "a dry run estimates the input tokens, actual: " + response.getInputTokens());
        expect(response.getOutputTokens(), 100, "a dry run's output is at most maxTokens");
        test(! SafetyUtil.isEmpty(response.getModel()), "a dry run's estimate names the model it is for");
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
        options.setSessionId("session");
        return options;
      `
    }
  ]
});
