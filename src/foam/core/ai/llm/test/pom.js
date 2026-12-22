/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.POM({
  name: 'test',
  files: [
    { name: 'FixedLLMService',            flags: 'js|java' },
    { name: 'CostTrackingLLMServiceTest', flags: 'js|java' },
    { name: 'LoggingLLMServiceTest',      flags: 'js|java' }
  ]
});
