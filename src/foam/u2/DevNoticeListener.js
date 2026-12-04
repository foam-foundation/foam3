/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2',
  name: 'DevNoticeListener',

  documentation: `Shows the dev notices of this page: those the watch loop sends (devNoticeDAO, the 'live'
    deployment journal) and those foam.u2.ViewReloader hands to show(). A banner (foam.u2.DevNoticeView on root)
    is shown one at a time and a new one replaces it; an INFO is a toast. devNoticeDAO keeps the current banner,
    so it is read at start and on every reset (which the DAO sends for events a page may have missed): a page
    that connects late, or reconnects, shows the truth.
    Created by foam.u2.LiveReload before the ViewReloader, which it exports itself to, in dev and test builds
    only.`,

  requires: [
    'foam.core.fs.DevNotice',
    'foam.core.fs.DevNoticeKind',
    'foam.log.LogLevel',
    'foam.u2.DevNoticeView'
  ],

  imports: [
    'devNoticeDAO',
    'notify?',
    'window'
  ],

  exports: [ 'as devNoticeListener' ],

  messages: [
    { name: 'NOT_BACK', message: 'The server did not come back within three minutes: see the watch terminal for why.' },
    { name: 'REFUSED',  message: 'The server did not restart: ' }
  ],

  properties: [
    {
      name: 'root',
      documentation: 'The element the banner is added to: the ApplicationController.'
    },
    {
      name: 'shown',
      documentation: 'The banner on screen, or null.'
    },
    {
      class: 'String',
      name: 'fromDAO',
      documentation: `The id of the last banner devNoticeDAO gave, shown or closed since. A re-read shows a banner
        only when the DAO's differs, so a closed one stays closed; one that finds none hides this one only: a banner
        ViewReloader showed is not in the DAO and stays.`
    },
    {
      name: 'behind',
      documentation: `The DevNotice of devNoticeDAO that a banner of this page (ViewReloader's) covers, shown again
        when that banner goes: the watch loop does not send a banner again while it still holds.`
    },
    {
      class: 'Int',
      name: 'heard',
      documentation: `Counts the puts and removes heard. A re-read that heard one while its select was out is stale:
        the push and the select travel apart.`
    },
    {
      class: 'Boolean',
      name: 'restarting',
      documentation: 'True while this page waits for a restart it asked for; the banner says so.'
    }
  ],

  methods: [
    function init() {
      this.SUPER();
      this.onDetach(this.devNoticeDAO.listen(this.onNotice));
      this.sync();
    },

    function show(notice) {
      /* A toast fades; a banner replaces the one shown. */
      if ( notice.kind.toast ) {
        this.notify?.(notice.message, '', this.LogLevel.INFO, true);
        return;
      }
      this.behind = notice.id === this.fromDAO ? null :
        this.shown?.data.id === this.fromDAO ? this.shown.data : this.behind;
      this.shown?.remove();
      this.shown = this.DevNoticeView.create({ data: notice }, this.__subContext__);
      this.root.add(this.shown);
    },

    function hide(opt_id) {
      /* Removes the banner shown, or only the one whose id is opt_id; the DAO's banner it covered comes back. */
      if ( ! this.shown || ( opt_id && this.shown.data.id !== opt_id ) ) return;
      var behind = this.shown.data.id === this.fromDAO ? null : this.behind;
      this.shown.remove();
      this.shown  = null;
      this.behind = null;
      if ( behind ) this.show(behind);
    },

    async function reloadWhenBack() {
      /* After a restart this page asked for. The page holds the old classes, so it reloads once the server has
         gone down and says it is ready again (/service/health answers 200 when the instance is UP; an app that
         reports MAINT while it starts is waited for). A server not back within three minutes failed to restart:
         the page stays and says so, since a reload would only show the browser's own error. */
      this.restarting = true;
      var down = false;
      for ( var waited = 0 ; waited < 180000 ; waited += 1000 ) {
        await new Promise(r => this.window.setTimeout(r, 1000));
        if ( ! this.restarting ) return;
        try {
          var response = await this.window.fetch('service/health', { cache: 'no-store' });
          // A proxy in front answers 502 while the server is down, where a direct server cuts the connection.
          if ( ! response.ok ) down = true;
          else if ( down ) return this.window.location.reload();
        } catch (e) {
          down = true;
        }
      }
      this.restarting = false;
      this.show(this.DevNotice.create({ id: 'restart-not-back', message: this.NOT_BACK, kind: this.DevNoticeKind.ERROR }));
    },

    function refused(reason) {
      /* The restart was refused (no permission, no live watch loop): stop waiting and say why. */
      this.restarting = false;
      this.show(this.DevNotice.create({ id: 'restart-refused', message: this.REFUSED + reason, kind: this.DevNoticeKind.ERROR }));
    }
  ],

  listeners: [
    function onNotice(op, notice) {
      /* FnSink shape from dao.listen(fn): (op, obj, sub). */
      if ( op === 'put' ) {
        this.heard++;
        if ( ! notice.kind.toast ) this.fromDAO = notice.id;
        this.show(notice);
      }
      else if ( op === 'remove' ) {
        this.heard++;
        if ( this.behind?.id === notice.id ) this.behind = null;
        this.hide(notice.id);
      }
      else if ( op === 'reset' ) this.sync();
    },
    {
      name: 'sync',
      isMerged: true,
      mergeDelay: 100,
      code: async function() {
        /* Shows the banner devNoticeDAO holds now: at start, and on a reset, which stands for events missed. */
        var heard   = this.heard;
        var current = ( await this.devNoticeDAO.select() ).array.filter(n => ! n.kind.toast).pop();
        if ( heard !== this.heard ) return;
        if ( ! current ) {
          this.behind = null;
          if ( this.fromDAO ) this.hide(this.fromDAO);
          this.fromDAO = '';
        } else if ( current.id !== this.fromDAO ) {
          this.fromDAO = current.id;
          this.show(current);
        }
      }
    }
  ]
});
