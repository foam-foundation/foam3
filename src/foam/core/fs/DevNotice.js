/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.fs',
  name: 'DevNotice',

  documentation: `One notice from the dev tooling to open pages: what happened, what it asks (kind) and the foam3
    command that deals with it, for example 'restart needed (...)' and './build.sh -T+HotSwap hotRestart' from the
    watch loop (tools/HotSwapLoop.js). devNoticeDAO in the 'live' deployment journal holds the current one, so a
    page that connects late still sees it; foam.u2.DevNoticeListener shows it.`,

  imports: [ 'watchLoopService?' ],

  requires: [ 'foam.box.HTTPException' ],

  properties: [
    { class: 'String', name: 'id' },
    { class: 'String', name: 'message' },
    { class: 'String', name: 'command' },
    {
      class: 'Enum',
      of: 'foam.core.fs.DevNoticeKind',
      name: 'kind'
    }
  ],

  actions: [
    {
      name: 'restart',
      label: 'Restart server',
      documentation: `Asks the watch loop to restart the server, as R in its terminal, then reloads the page once the
        server answers again. Offered on a restart notice when watchLoopService is there and the user holds
        watchloop.restart, the permission the service checks.`,
      availablePermissions: [ 'watchloop.restart' ],
      isAvailable: function(kind, watchLoopService) { return kind === foam.core.fs.DevNoticeKind.RESTART && !! watchLoopService; },
      code: async function(X) {
        // The loop stops the server as soon as it reads the ask, often before this call's answer is sent, so the
        // page waits for the server from the moment it asks. A refusal answers with its reason; an answer cut
        // off (an HTTPException) is the restart itself.
        X.devNoticeListener?.reloadWhenBack();
        try {
          await this.watchLoopService.restart(X);
        } catch (e) {
          if ( ! this.HTTPException.isInstance(e) ) X.devNoticeListener?.refused(e.data?.message || e.message);
        }
      }
    },
    {
      name: 'reloadPage',
      label: 'Reload page',
      isAvailable: function(kind) { return kind === foam.core.fs.DevNoticeKind.RELOAD; },
      code: function(X) { X.window.location.reload(); }
    }
  ]
});
