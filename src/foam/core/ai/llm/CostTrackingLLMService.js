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
    Decorator that totals the tokens of every call by its agentName, and logs
    the running total with each call, so the last line for an agentName is
    what that run cost so far. Stack via CSpec decorators like
    LoggingLLMService.

    A real call adds the tokens the provider reports. A dry run
    (options.dryRun) is not passed on: it adds an estimate, a quarter of the
    system prompt and prompt characters as input, and maxTokens as the most
    output, and answers with an empty response. A dry run and a real run with
    the same agentName are totalled apart.
  `,

  javaImports: [
    'foam.ai.llm.ChatMessage',
    'foam.ai.llm.LLMOptions',
    'foam.ai.llm.LLMResponse',
    'foam.core.logger.Loggers',
    'java.util.HashMap',
    'java.util.Map'
  ],

  javaCode: `
    // agentName, with " (dry run)" for a dry run → { calls, input tokens, output tokens }
    private final Map<String, long[]> totals_ = new HashMap<>();
  `,

  methods: [
    {
      name: 'complete',
      javaCode: `
        LLMOptions options = request.getOptions();
        if ( options.getDryRun() ) {
          record_(x, options, ( length_(options.getSystemPrompt()) + length_(request.getPrompt()) ) / 4, options.getMaxTokens());
          return new LLMResponse();
        }
        LLMResponse response = getDelegate().complete(x, request);
        record_(x, options, response.getInputTokens(), response.getOutputTokens());
        return response;
      `
    },
    {
      name: 'chat',
      javaCode: `
        LLMOptions options = request.getOptions();
        if ( options.getDryRun() ) {
          long characters = length_(options.getSystemPrompt());
          for ( ChatMessage m : request.getMessages() ) characters += length_(m.getContent());
          record_(x, options, characters / 4, options.getMaxTokens());
          return new LLMResponse();
        }
        LLMResponse response = getDelegate().chat(x, request);
        record_(x, options, response.getInputTokens(), response.getOutputTokens());
        return response;
      `
    },
    {
      name: 'totals',
      type: 'long[]',
      args: 'String agentName, boolean dryRun',
      documentation: 'The totals so far for agentName: { calls, input tokens, output tokens }.',
      synchronized: true,
      javaCode: `
        long[] t = totals_.get(key_(agentName, dryRun));
        return t == null ? new long[3] : t.clone();
      `
    },
    {
      name: 'record_',
      args: 'Context x, foam.ai.llm.LLMOptions options, long inputTokens, long outputTokens',
      synchronized: true,
      javaCode: `
        String key = key_(options.getAgentName(), options.getDryRun());
        long[] t   = totals_.computeIfAbsent(key, k -> new long[3]);
        t[0]++;
        t[1] += inputTokens;
        t[2] += outputTokens;

        Loggers.logger(x, this).info(key, "calls", t[0], "inputTokens", t[1],
          options.getDryRun() ? "maxOutputTokens" : "outputTokens", t[2]);
      `
    },
    {
      name: 'key_',
      type: 'String',
      args: 'String agentName, boolean dryRun',
      javaCode: `return agentName + ( dryRun ? " (dry run)" : "" );`
    },
    {
      name: 'length_',
      type: 'long',
      args: 'String s',
      javaCode: `return s == null ? 0 : s.length();`
    }
  ]
});
