/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.POM({
  name: 'test',
  files: [
    { name: 'RAGNote',        flags: 'js&test|java&test' },
    { name: 'RAGTest',        flags: 'js&test|java&test' },
    { name: 'RAGServiceTest', flags: 'js&test|java&test' },
    { name: 'EmbeddingSyncBenchmark', flags: 'js&test|java&test' }
  ]
});
