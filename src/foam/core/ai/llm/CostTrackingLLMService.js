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

    Each call adds the tokens of its response: new input, input read from the
    provider's prompt cache, input written to it, and output. Providers bill
    these at different rates, so they are totalled apart. A dry run
    (options.dryRun) adds the provider's estimate instead, and is totalled
    apart from real calls with the same agentName.
  `,

  javaImports: [
    'foam.ai.llm.LLMResponse',
    'foam.core.logger.Loggers',
    'java.util.HashMap',
    'java.util.Map'
  ],

  javaCode: `
    // agentName, with " (dry run)" for a dry run → { calls, input, cache read, cache write, output } tokens
    private final Map<String, long[]> totals_ = new HashMap<>();
  `,

  methods: [
    {
      name: 'complete',
      javaCode: `
        LLMResponse response = getDelegate().complete(x, request);
        record_(x, request.getOptions(), response);
        return response;
      `
    },
    {
      name: 'chat',
      javaCode: `
        LLMResponse response = getDelegate().chat(x, request);
        record_(x, request.getOptions(), response);
        return response;
      `
    },
    {
      name: 'totals',
      type: 'long[]',
      args: 'String agentName, boolean dryRun',
      documentation: 'The totals so far for agentName: { calls, input, cache read, cache write, output } tokens.',
      synchronized: true,
      javaCode: `
        long[] t = totals_.get(key_(agentName, dryRun));
        return t == null ? new long[5] : t.clone();
      `
    },
    {
      name: 'record_',
      args: 'Context x, foam.ai.llm.LLMOptions options, foam.ai.llm.LLMResponse response',
      synchronized: true,
      javaCode: `
        String key = key_(options.getAgentName(), options.getDryRun());
        long[] t   = totals_.computeIfAbsent(key, k -> new long[5]);
        t[0]++;
        t[1] += response.getInputTokens();
        t[2] += response.getCacheReadTokens();
        t[3] += response.getCacheWriteTokens();
        t[4] += response.getOutputTokens();

        Loggers.logger(x, this).info(key, "calls", t[0], "inputTokens", t[1],
          "cacheReadTokens", t[2], "cacheWriteTokens", t[3],
          options.getDryRun() ? "maxOutputTokens" : "outputTokens", t[4]);
      `
    },
    {
      name: 'key_',
      type: 'String',
      args: 'String agentName, boolean dryRun',
      javaCode: `return agentName + ( dryRun ? " (dry run)" : "" );`
    }
  ]
});
