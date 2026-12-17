foam.POM({
  name: 'llm',

  projects: [
    { name: 'provider/pom' },
    { name: 'test/pom', flags: 'test' }
  ],

  files: [
    { name: 'LLMCost',                flags: 'js|java' },
    { name: 'CostTrackingLLMService', flags: 'js|java' },
    { name: 'LoggingLLMService',      flags: 'js|java' },
    { name: 'PMLLMService',           flags: 'js|java' },
    { name: 'ServerRAGService',       flags: 'js|java' }
  ]
});
