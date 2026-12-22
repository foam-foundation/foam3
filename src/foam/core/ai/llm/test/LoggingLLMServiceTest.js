/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm.test',
  name: 'LoggingLLMServiceTest',
  extends: 'foam.core.test.Test',

  documentation: `LoggingLLMService logs each call's prompts and response only when
    logContent is on.`,

  javaImports: [
    'foam.ai.llm.ChatMessage',
    'foam.ai.llm.ChatRequest',
    'foam.ai.llm.CompletionRequest',
    'foam.ai.llm.LLMOptions',
    'foam.core.ai.llm.LoggingLLMService',
    'foam.core.logger.AbstractLogger',
    'foam.lang.X',
    'java.util.ArrayList',
    'java.util.List'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        // Keeps each logged line, in order.
        List<String> lines = new ArrayList<>();
        X y = x.put("logger", new AbstractLogger() {
          public void log(Object... args)     { lines.add(combine(args)); }
          public void info(Object... args)    { lines.add(combine(args)); }
          public void warning(Object... args) { lines.add(combine(args)); }
          public void error(Object... args)   { lines.add(combine(args)); }
          public void debug(Object... args)   { lines.add(combine(args)); }
        });

        LoggingLLMService service = new LoggingLLMService(y);
        service.setDelegate(new FixedLLMService());

        service.complete(y, completion());
        expect(log(lines), "LoggingLLMService,complete,model=fixed,in=10,out=20",
          "without logContent, a call logs its model and tokens only");

        service.setLogContent(true);
        lines.clear();
        service.complete(y, completion());
        expect(log(lines),
          "LoggingLLMService,complete,model=fixed,in=10,out=20 | LoggingLLMService,system,Write samples. | LoggingLLMService,prompt,the chunk | LoggingLLMService,response,reply",
          "with logContent, a completion also logs its system prompt, prompt and response");

        lines.clear();
        service.chat(y, chat());
        expect(log(lines),
          "LoggingLLMService,chat,model=fixed,in=10,out=20 | LoggingLLMService,system,Write samples. | LoggingLLMService,user,the chunk | LoggingLLMService,response,reply",
          "with logContent, a chat also logs its system prompt, each message and the response");
      `
    },
    {
      name: 'log',
      documentation: 'The logged lines joined with " | ", without the call\'s time, which varies.',
      type: 'String',
      args: 'List<String> lines',
      javaCode: `
        return String.join(" | ", lines).replaceAll(",\\\\d+ms", "");
      `
    },
    {
      name: 'completion',
      type: 'foam.ai.llm.CompletionRequest',
      javaCode: `
        CompletionRequest request = new CompletionRequest();
        request.setOptions(options());
        request.setPrompt("the chunk");
        return request;
      `
    },
    {
      name: 'chat',
      type: 'foam.ai.llm.ChatRequest',
      javaCode: `
        ChatMessage message = new ChatMessage();
        message.setContent("the chunk");

        ChatRequest request = new ChatRequest();
        request.setOptions(options());
        request.setMessages(new ChatMessage[] { message });
        return request;
      `
    },
    {
      name: 'options',
      documentation: 'A request\'s options must be set in Java: LLMRequest.options has only a JS factory.',
      type: 'foam.ai.llm.LLMOptions',
      javaCode: `
        LLMOptions options = new LLMOptions();
        options.setSystemPrompt("Write samples.");
        return options;
      `
    }
  ]
});
