/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.POM({
  name: "browser",

  projects: [
    { name: 'test/pom', flags: 'test' }
  ],

  files: [
    { name: 'BrowserAgent',                         flags: "js|java" },
    { name: 'BrowserConfig',                        flags: "js|java" }
  ]
});
