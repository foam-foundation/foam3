foam.POM({
  name: 'reflowai',

  projects: [
    { name: 'mcp/pom' }
  ],

  files: [
    // FLOW/Agent command — registered as both 'agent' and '?'
    { name: 'AgentCommand',   flags: 'js|java' },

    // UI controller for interactive LLM prompting
    { name: 'LLMCommand',     flags: 'js|java' },

    // Command to allow LLMs to ask questions and get results
    { name: 'AskCommand', flags: 'js|java' },

    // Block for proposing the execution of another command
    { name: 'Propose', flags: 'js' },

    // One execute_command tool that gives an AI agent the Reflow prompt
    { name: 'CommandTool', flags: 'js' },

    // One request in which the model may run scripts through CommandTool before it answers
    { name: 'CommandChat', flags: 'js' },

    // Read-only chat bubble for a prompt or reply, aligned left or right
    { name: 'ChatBubbleView', flags: 'js' }
  ]
});
