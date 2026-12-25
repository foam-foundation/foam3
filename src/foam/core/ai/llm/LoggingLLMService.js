/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm',
  name: 'LoggingLLMService',
  extends: 'foam.ai.llm.ProxyLLMService',

  implements: [
    'foam.core.auth.EnabledAware'
  ],

  documentation: `
    Decorator that logs LLM requests, token usage, latency, and errors, and
    a traced call's prompts and response (LLMOptions.trace) as one record,
    with a separator before each part. Disabled, it logs nothing. Stack via CSpec decorators just like DAO decorators.
  `,

  javaImports: [
    'foam.ai.llm.ChatMessage',
    'foam.ai.llm.LLMOptions',
    'foam.ai.llm.LLMResponse',
    'foam.core.logger.Logger',
    'foam.util.SafetyUtil'
  ],

  properties: [
    {
      class: 'Boolean',
      name: 'enabled',
      value: true
    }
  ],

  methods: [
    {
      name: 'complete',
      javaCode: `
        // Bail out early when disabled: it avoids a check at each log call, and a NullLogger
        // would still build the trace only to discard it.
        if ( ! getEnabled() ) return getDelegate().complete(x, request);

        Logger logger = (Logger) x.get("logger");
        long   start  = System.currentTimeMillis();
        try {
          LLMResponse response = getDelegate().complete(x, request);
          long ms = System.currentTimeMillis() - start;
          logger.info(
            this.getClass().getSimpleName(),
            "complete",
            "model=" + response.getModel(),
            "in=" + response.getInputTokens(),
            "out=" + response.getOutputTokens(),
            ms + "ms"
          );
          if ( request.getOptions().getTrace() )
            logger.info(this.getClass().getSimpleName(), "trace",
              trace_(request.getOptions(), "----- prompt -----\\n" + request.getPrompt() + "\\n", response, ms));
          return response;
        } catch ( Exception e ) {
          long ms = System.currentTimeMillis() - start;
          logger.error(
            this.getClass().getSimpleName(),
            "complete", "FAILED",
            e.getMessage(),
            ms + "ms"
          );
          throw e;
        }
      `
    },
    {
      name: 'chat',
      javaCode: `
        if ( ! getEnabled() ) return getDelegate().chat(x, request);

        Logger logger = (Logger) x.get("logger");
        long   start  = System.currentTimeMillis();
        try {
          LLMResponse response = getDelegate().chat(x, request);
          long ms = System.currentTimeMillis() - start;
          logger.info(
            this.getClass().getSimpleName(),
            "chat",
            "model=" + response.getModel(),
            "in=" + response.getInputTokens(),
            "out=" + response.getOutputTokens(),
            ms + "ms"
          );
          if ( request.getOptions().getTrace() ) {
            StringBuilder messages = new StringBuilder();
            for ( ChatMessage m : request.getMessages() )
              messages.append("----- ").append(m.getRole().getLabel()).append(" -----\\n").append(m.getContent()).append("\\n");
            logger.info(this.getClass().getSimpleName(), "trace", trace_(request.getOptions(), messages.toString(), response, ms));
          }
          return response;
        } catch ( Exception e ) {
          long ms = System.currentTimeMillis() - start;
          logger.error(
            this.getClass().getSimpleName(),
            "chat", "FAILED",
            e.getMessage(),
            ms + "ms"
          );
          throw e;
        }
      `
    },
    {
      name: 'trace_',
      documentation: 'A traced call as one record: the request, its system prompt and its prompt or messages, then the response.',
      type: 'String',
      args: 'LLMOptions options, String request, LLMResponse response, long ms',
      javaCode: `
        StringBuilder sb = new StringBuilder("\\n===== start request: ").append(response.getModel()).append(" =====\\n");
        if ( ! SafetyUtil.isEmpty(options.getSystemPrompt()) )
          sb.append("----- system -----\\n").append(options.getSystemPrompt()).append("\\n");
        return sb.append(request)
          .append("===== response: in=").append(response.getInputTokens())
          .append(" out=").append(response.getOutputTokens())
          .append(" ").append(ms).append("ms =====\\n")
          .append(response.getContent())
          .append("\\n===== end request =====")
          .toString();
      `
    }
  ]
});
