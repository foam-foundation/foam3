/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.fs',
  name: 'DevNotice',

  documentation: `One notice from the dev tooling to open pages: what happened and the foam3 command that deals
    with it, for example 'restart needed (...)' and './build.sh -T+HotSwap hotRestart' from the watch loop
    (tools/HotSwapLoop.js). Carried by devNoticeDAO in the 'live' deployment journal, shown by
    foam.u2.DevNoticeListener. A notice with clears set removes the one shown (the loop sends it after a restart).`,

  properties: [
    { class: 'String',  name: 'id' },
    { class: 'String',  name: 'message' },
    { class: 'String',  name: 'command' },
    { class: 'Boolean', name: 'clears' }
  ]
});
