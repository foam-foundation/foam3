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
    a traced call's prompts and response (LLMOptions.trace). Disabled, it
    logs nothing. Stack via CSpec decorators just like DAO decorators.
  `,

  javaImports: [
    'foam.ai.llm.ChatMessage',
    'foam.ai.llm.LLMResponse',
    'foam.core.logger.Logger'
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
          if ( request.getOptions().getTrace() ) {
            logger.info(this.getClass().getSimpleName(), "system", request.getOptions().getSystemPrompt());
            logger.info(this.getClass().getSimpleName(), "prompt", request.getPrompt());
            logger.info(this.getClass().getSimpleName(), "response", response.getContent());
          }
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
            logger.info(this.getClass().getSimpleName(), "system", request.getOptions().getSystemPrompt());
            for ( ChatMessage m : request.getMessages() )
              logger.info(this.getClass().getSimpleName(), m.getRole().getLabel(), m.getContent());
            logger.info(this.getClass().getSimpleName(), "response", response.getContent());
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
    }
  ]
});
