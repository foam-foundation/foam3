/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm.test',
  name: 'CostTrackingLLMServiceTest',
  extends: 'foam.core.test.Test',

  documentation: `CostTrackingLLMService totals real calls with the provider's
    tokens and dry runs with an estimate, by agentName, and never passes a dry
    run on; a provider answers a dry run without sending it.`,

  javaImports: [
    'foam.ai.llm.ChatMessage',
    'foam.ai.llm.ChatRequest',
    'foam.ai.llm.CompletionRequest',
    'foam.ai.llm.LLMOptions',
    'foam.ai.llm.LLMResponse',
    'foam.core.ai.llm.CostTrackingLLMService',
    'foam.core.ai.llm.provider.OllamaLLMService',
    'foam.util.SafetyUtil',
    'java.util.Arrays'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        FixedLLMService        provider = new FixedLLMService();
        CostTrackingLLMService tracker  = new CostTrackingLLMService();
        tracker.setDelegate(provider);

        // Real calls: passed on, totalled with the provider's tokens.
        LLMResponse response = tracker.complete(x, completion("12345678", "1234", 100, false));
        tracker.chat(x, chat("1234", 50, false));

        expect(response.getContent(), "reply", "a real call returns the provider's reply");
        expect(provider.getCalls(), 2, "real calls reach the provider");
        test(Arrays.equals(tracker.totals("test", false), new long[] { 2, 20, 10, 6, 40 }),
          "real calls add the provider's new input, cache read, cache write and output tokens, actual: " + Arrays.toString(tracker.totals("test", false)));

        // Dry runs: answered by the tracker, estimated.
        response = tracker.complete(x, completion("12345678", "1234", 100, true));
        tracker.chat(x, chat("1234", 50, true));

        expect(provider.getCalls(), 2, "a dry run never reaches the provider");
        test(SafetyUtil.isEmpty(response.getContent()), "a dry run answers with an empty response");
        // complete: (8 + 4) / 4 = 3 input tokens, at most 100 out; chat: (8 + 4) / 4 = 3, at most 50; nothing cached
        test(Arrays.equals(tracker.totals("test", true), new long[] { 2, 6, 0, 0, 150 }),
          "dry runs add an estimate, apart from real calls, actual: " + Arrays.toString(tracker.totals("test", true)));
        test(Arrays.equals(tracker.totals("other", false), new long[] { 0, 0, 0, 0, 0 }),
          "another agentName has its own totals");

        // A provider without a tracker in front sends nothing for a dry run.
        response = new OllamaLLMService().complete(x, completion("12345678", "1234", 100, true));
        test(response != null && SafetyUtil.isEmpty(response.getContent()),
          "a provider answers a dry run with an empty response, without calling the model");
      `
    },
    {
      name: 'completion',
      type: 'foam.ai.llm.CompletionRequest',
      args: 'String systemPrompt, String prompt, int maxTokens, boolean dryRun',
      javaCode: `
        CompletionRequest request = new CompletionRequest();
        request.setOptions(options(systemPrompt, maxTokens, dryRun));
        request.setPrompt(prompt);
        return request;
      `
    },
    {
      name: 'chat',
      documentation: 'A chat with a system prompt of 8 characters, one message, and one empty message.',
      type: 'foam.ai.llm.ChatRequest',
      args: 'String content, int maxTokens, boolean dryRun',
      javaCode: `
        ChatMessage message = new ChatMessage();
        message.setContent(content);

        ChatRequest request = new ChatRequest();
        request.setOptions(options("12345678", maxTokens, dryRun));
        request.setMessages(new ChatMessage[] { message, new ChatMessage() });
        return request;
      `
    },
    {
      name: 'options',
      documentation: 'A request\'s options must be set in Java: LLMRequest.options has only a JS factory.',
      type: 'foam.ai.llm.LLMOptions',
      args: 'String systemPrompt, int maxTokens, boolean dryRun',
      javaCode: `
        LLMOptions options = new LLMOptions();
        options.setSystemPrompt(systemPrompt);
        options.setMaxTokens(maxTokens);
        options.setDryRun(dryRun);
        options.setAgentName("test");
        return options;
      `
    }
  ]
});
