/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.dataset.test',
  name: 'ParagraphDatasetGenerator',
  extends: 'foam.core.ai.dataset.AbstractDatasetGenerator',

  documentation: 'Generator for tests: one chunk per paragraph, and a one-line prompt.',

  methods: [
    {
      name: 'chunk',
      javaCode: `return content.split("\\n\\n");`
    },
    {
      name: 'buildSystemPrompt',
      javaCode: `return "Write training samples.";`
    }
  ]
});
