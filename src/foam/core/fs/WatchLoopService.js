/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.INTERFACE({
  package: 'foam.core.fs',
  name: 'WatchLoopService',

  client: true,
  skeleton: true,

  documentation: `The watch loop that runs this server (./build.sh -T+HotSwap --watch, tools/HotSwapLoop.js), as
    a page can reach it: the Restart server action of a foam.core.fs.DevNotice. Served by the 'live' deployment
    journal only.`,

  methods: [
    {
      name: 'restart',
      async: true,
      documentation: 'Ask the loop to restart the server, as R in its terminal. Returns once the loop has the request; the server stops soon after.',
      args: 'Context x'
    }
  ]
});
