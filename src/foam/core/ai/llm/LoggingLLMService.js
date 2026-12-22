/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm',
  name: 'LoggingLLMService',
  extends: 'foam.ai.llm.ProxyLLMService',

  documentation: `
    Decorator that logs LLM requests, token usage, latency, and errors.
    Stack via CSpec decorators just like DAO decorators.
  `,

  javaImports: [
    'foam.ai.llm.ChatMessage',
    'foam.ai.llm.LLMResponse',
    'foam.core.logger.Logger'
  ],

  properties: [
    {
      class: 'Boolean',
      name: 'logContent',
      documentation: `Also logs each request's prompts and the response's text. For
        debugging only: the log then holds everything sent to and returned by the model.`
    }
  ],

  methods: [
    {
      name: 'complete',
      javaCode: `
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
          if ( getLogContent() ) {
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
          if ( getLogContent() ) {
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
