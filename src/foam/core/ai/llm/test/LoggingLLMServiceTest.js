/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm.test',
  name: 'LoggingLLMServiceTest',
  extends: 'foam.core.test.Test',

  documentation: `LoggingLLMService logs a call's prompts and response only when the
    call's options have trace on, as one record with a separator before each part,
    and nothing when it is disabled.`,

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

        service.complete(y, completion(false));
        expect(log(lines), "LoggingLLMService,complete,model=fixed,in=10,out=20,Nms",
          "without trace, a call logs its model and tokens only");

        lines.clear();
        service.complete(y, completion(true));
        expect(log(lines),
          "LoggingLLMService,complete,model=fixed,in=10,out=20,Nms | LoggingLLMService,trace,\\n" +
          "===== start request: fixed =====\\n" +
          "----- system -----\\nWrite samples.\\n" +
          "----- prompt -----\\nthe chunk\\n" +
          "===== response: in=10 out=20 Nms =====\\nreply\\n" +
          "===== end request =====",
          "with trace, a completion also logs its system prompt, prompt and response as one record");

        lines.clear();
        service.chat(y, chat(true));
        expect(log(lines),
          "LoggingLLMService,chat,model=fixed,in=10,out=20,Nms | LoggingLLMService,trace,\\n" +
          "===== start request: fixed =====\\n" +
          "----- system -----\\nWrite samples.\\n" +
          "----- user -----\\nthe chunk\\n" +
          "===== response: in=10 out=20 Nms =====\\nreply\\n" +
          "===== end request =====",
          "with trace, a chat also logs its system prompt, each message by its role and the response as one record");

        service.setEnabled(false);
        lines.clear();
        service.complete(y, completion(true));
        service.chat(y, chat(true));
        expect(log(lines), "", "disabled, the service logs nothing, not even a traced call");
      `
    },
    {
      name: 'log',
      documentation: 'The logged lines joined with " | ", with each time as Nms, since it varies.',
      type: 'String',
      args: 'List<String> lines',
      javaCode: `
        return String.join(" | ", lines).replaceAll("\\\\d+ms", "Nms");
      `
    },
    {
      name: 'completion',
      type: 'foam.ai.llm.CompletionRequest',
      args: 'boolean trace',
      javaCode: `
        CompletionRequest request = new CompletionRequest();
        request.setOptions(options(trace));
        request.setPrompt("the chunk");
        return request;
      `
    },
    {
      name: 'chat',
      type: 'foam.ai.llm.ChatRequest',
      args: 'boolean trace',
      javaCode: `
        ChatMessage message = new ChatMessage();
        message.setContent("the chunk");

        ChatRequest request = new ChatRequest();
        request.setOptions(options(trace));
        request.setMessages(new ChatMessage[] { message });
        return request;
      `
    },
    {
      name: 'options',
      documentation: 'A request\'s options must be set in Java: LLMRequest.options has only a JS factory.',
      type: 'foam.ai.llm.LLMOptions',
      args: 'boolean trace',
      javaCode: `
        LLMOptions options = new LLMOptions();
        options.setSystemPrompt("Write samples.");
        options.setTrace(trace);
        return options;
      `
    }
  ]
});
