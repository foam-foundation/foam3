/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm.test',
  name: 'FixedLLMService',
  implements: [ 'foam.ai.llm.LLMService' ],

  documentation: 'Stands in for a provider: counts its calls, and reports 10 new input, 5 cache read, 3 cache write and 20 output tokens for each.',

  javaImports: [
    'foam.ai.llm.LLMResponse'
  ],

  properties: [
    {
      class: 'Int',
      name: 'calls'
    }
  ],

  methods: [
    {
      name: 'complete',
      javaCode: `return reply_();`
    },
    {
      name: 'chat',
      javaCode: `return reply_();`
    },
    {
      name: 'reply_',
      type: 'foam.ai.llm.LLMResponse',
      javaCode: `
        setCalls(getCalls() + 1);
        LLMResponse response = new LLMResponse();
        response.setContent("reply");
        response.setModel("fixed");
        response.setInputTokens(10);
        response.setCacheReadTokens(5);
        response.setCacheWriteTokens(3);
        response.setOutputTokens(20);
        return response;
      `
    }
  ]
});
