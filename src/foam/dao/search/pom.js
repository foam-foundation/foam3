/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.POM({
  name: 'search',
  projects: [
    { name: 'test/pom', flags: 'test' }
  ],
  files: [
    { name: 'SearchScoreAware',      flags: 'js|java' },
    { name: 'Corpus',                flags: 'js|java' },
    { name: 'CorpusModelRefinement', flags: 'js' },
    { name: 'CorpusRefinement',      flags: 'genjava' }
  ]
});
