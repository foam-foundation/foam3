/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.test',
  name: 'DevNoticeViewTest',
  extends: 'foam.core.test.JSTest',

  documentation: `DevNoticeListener shows the current banner of devNoticeDAO as a DevNoticeView: the message, the
    notice's actions by kind (Restart server when a command and watchLoopService are there, Reload page for
    RELOAD), the command in a CopyBorder whose button shows without hover, and a close action. A page that
    starts late reads the banner already there; a new banner replaces the shown one, a remove (the clear after a
    restart) hides it, and an INFO is a toast. show() and hide() serve foam.u2.ViewReloader.`,

  requires: [
    'foam.core.fs.DevNotice',
    'foam.core.fs.DevNoticeKind',
    'foam.u2.DevNoticeListener'
  ],

  methods: [
    {
      name: 'runTest',
      code: async function(x) {
        var toasts   = [];
        var restarts = 0;
        var answer   = () => Promise.resolve();
        var asked    = [];
        x = x.createSubContext({
          auth:             { check: async (_, p) => { asked.push(p); return true; } },
          devNoticeDAO:     foam.dao.MDAO.create({ of: 'foam.core.fs.DevNotice' }, x),
          notify:           m => toasts.push(m),
          watchLoopService: { restart: () => { restarts++; return answer(); } }
        });
        var root    = foam.u2.Element.create(null, x);
        root.write();
        var banners = () => Array.from(root.el_().querySelectorAll('.foam-u2-DevNoticeView'));
        // The buttons shown: an action that is not available stays in the DOM with display none, set a frame later.
        var actions = el => Array.from(el.querySelectorAll('.foam-u2-ActionView'))
          .filter(a => getComputedStyle(a).display !== 'none').map(a => a.textContent.trim()).join(', ');
        var command = './build.sh -T+HotSwap hotRestart';

        await x.devNoticeDAO.put(this.DevNotice.create({ id: 'notice-1-1', message: 'restart needed (new or removed static fields in Issue)', command: command, kind: this.DevNoticeKind.RESTART }, x));
        var listener = this.DevNoticeListener.create({ root: root }, x);
        var settle   = () => new Promise(r => setTimeout(r, 200));
        // The first banner comes through the merged sync (100 ms), a select, then a render; availability lands a frame after.
        await settle();
        await settle();
        var b = banners();
        x.test(b.length === 1, 'a page that starts after the notice still shows it: one banner, got ' + b.length);
        x.test(b[0] && b[0].innerText.includes('restart needed (new or removed static fields in Issue)'), 'the banner shows the reason');
        x.test(b[0] && actions(b[0]) === 'Restart server, Close', 'a restart notice offers Restart server and Close, got ' + ( b[0] && actions(b[0]) ));
        x.test(asked.includes('watchloop.restart'), 'Restart server is offered only to a user who holds watchloop.restart, the permission the service checks');
        x.test(b[0] && b[0].style.borderLeftColor !== '', 'its edge has the colour of its kind');
        var border = b[0] && b[0].querySelector('.foam-u2-borders-CopyBorder');
        x.test(border && border.innerText.includes(command), 'the command sits in a copy border');
        x.test(listener.shown && listener.shown.copyText === command, 'the copy button copies exactly the command');
        var button = border && border.querySelector('.foam-u2-borders-CopyBorder-copy-button');
        x.test(button && getComputedStyle(button).opacity === '1', 'the copy button shows without hover');

        await x.devNoticeDAO.put(this.DevNotice.create({ id: 'notice-1-2', message: 'swapped 2 classes in 3.1 s', kind: this.DevNoticeKind.INFO }, x));
        x.test(toasts.includes('swapped 2 classes in 3.1 s'), 'an info notice is a toast');
        x.test(banners().length === 1 && banners()[0].innerText.includes('static fields in Issue'), 'and leaves the banner as it was');

        await x.devNoticeDAO.put(this.DevNotice.create({ id: 'notice-1-3', message: 'restart needed (pom.js or a journal changed)', command: command, kind: this.DevNoticeKind.RESTART }, x));
        b = banners();
        x.test(b.length === 1 && b[0].innerText.includes('pom.js or a journal changed'), 'a second banner replaces the first: one banner');

        await x.devNoticeDAO.remove(listener.shown.data);
        x.test(banners().length === 0 && ! listener.shown, 'a remove (the clear after a restart) hides the banner');
        // The watcher keeps only the current banner; this DAO was filled by hand.
        await x.devNoticeDAO.removeAll();

        var missed = this.DevNotice.create({ id: 'notice-1-4', message: 'StringUtil.java:28: error: \';\' expected', kind: this.DevNoticeKind.ERROR }, x);
        await x.devNoticeDAO.put(missed);
        x.devNoticeDAO.index.remove(missed);
        x.devNoticeDAO.pub('on', 'reset');
        await settle();
        x.test(banners().length === 0, 'a remove the page missed, then a reset: the banner is re-read and goes');
        x.devNoticeDAO.index.put(missed);
        x.devNoticeDAO.pub('on', 'reset');
        await settle();
        x.test(banners().length === 1 && banners()[0].innerText.includes('StringUtil.java:28'), 'a put the page missed, then a reset: the banner shows');
        listener.shown.dismiss();
        x.devNoticeDAO.pub('on', 'reset');
        await settle();
        x.test(banners().length === 0, 'a banner closed with Close stays closed on a reset, though the DAO still holds it');
        await x.devNoticeDAO.remove(missed);

        var late = this.DevNotice.create({ id: 'notice-1-5', message: 'restart needed (pom.js or a journal changed)', command: command, kind: this.DevNoticeKind.RESTART }, x);
        // The re-read's select reads the DAO empty, then is held while the put is pushed.
        var dao = x.devNoticeDAO, release, gate = new Promise(r => release = r);
        dao.select = async function() { var r = await foam.dao.MDAO.prototype.select.apply(this, arguments); await gate; return r; };
        dao.pub('on', 'reset');
        await settle();
        await dao.put(late);
        release();
        await settle();
        delete dao.select;
        x.test(banners().length === 1 && listener.shown.data.id === 'notice-1-5', 'a re-read whose select was out when a put arrived is dropped: the pushed banner stays');

        // The loop does not send a banner again while it holds, so the page keeps the one its own banner covers.
        var reloadNotice = () => this.DevNotice.create({ id: 'reload:/src/a/Over.js', message: 'Over.js: reload the page to see this change.', kind: this.DevNoticeKind.RELOAD }, x);
        listener.show(reloadNotice());
        x.test(listener.shown.data.id === 'reload:/src/a/Over.js', 'a reloader banner covers the restart banner');
        listener.hide('reload:/src/a/Over.js');
        x.test(banners().length === 1 && listener.shown?.data.id === 'notice-1-5', 'when it goes, the restart banner it covered comes back');
        listener.shown.dismiss();
        listener.show(reloadNotice());
        listener.hide('reload:/src/a/Over.js');
        x.test(banners().length === 0, 'a restart banner closed with Close does not come back after a reloader banner');
        await x.devNoticeDAO.put(late.clone());
        listener.show(reloadNotice());
        await x.devNoticeDAO.remove(late);
        listener.hide('reload:/src/a/Over.js');
        x.test(banners().length === 0, 'one removed while covered (the clear after a restart) does not come back');

        listener.show(this.DevNotice.create({ id: 'reload:/src/a/Thing.js', message: 'Thing.js: reload the page to see this change.', kind: this.DevNoticeKind.RELOAD }, x));
        await settle();
        b = banners();
        x.test(b.length === 1 && actions(b[0]) === 'Reload page, Close', 'a reload notice with no command offers Reload page and Close, got ' + ( b[0] && actions(b[0]) ));
        listener.hide('reload:/src/other.js');
        x.test(banners().length === 1, 'hide with another id leaves the banner');
        x.devNoticeDAO.pub('on', 'reset');
        await settle();
        x.test(banners().length === 1, 'a reset leaves a banner the reloader showed: it is not in the DAO');
        listener.hide('reload:/src/a/Thing.js');
        x.test(banners().length === 0, 'hide with its id removes it');

        listener.show(this.DevNotice.create({ id: 'notice-1-jbr', message: 'no JetBrains Runtime', command: './build.sh -T+HotSwap installJbr', kind: this.DevNoticeKind.ERROR }, x));
        await settle();
        x.test(actions(banners()[0]) === 'Close', 'a notice of another kind with a command of its own gets no Restart server, got ' + actions(banners()[0]));
        listener.hide();

        listener.show(this.DevNotice.create({ id: 'reload:/src/a/Thing.js', message: 'Thing.js did not load', kind: this.DevNoticeKind.ERROR }, x));
        listener.shown.dismiss();
        x.test(banners().length === 0 && ! listener.shown, 'dismiss (the close button) removes the banner and the listener knows');

        x.test(restarts === 0, 'nothing restarts unless the button is pressed');

        // Restart server: the loop stops the server as soon as it reads the ask, so the answer may never come.
        var press = () => this.DevNotice.create({ id: 'notice-1-6', message: 'restart needed (pom.js or a journal changed)', command: command, kind: this.DevNoticeKind.RESTART }, listener.__subContext__).restart();
        answer = () => new Promise(() => {});
        press();
        await settle();
        x.test(restarts === 1 && listener.restarting, 'the page waits for the server from the moment it asks, though the answer never comes');
        listener.restarting = false;

        answer = () => Promise.reject(foam.box.HTTPException.create({ message: 'Failed to fetch' }));
        press();
        await settle();
        x.test(listener.restarting && ! listener.shown, 'an answer cut off by the restart is not an error: the page keeps waiting');
        listener.restarting = false;

        answer = () => Promise.reject(foam.box.RPCErrorMessage.create({ data: { message: 'The watch loop has stopped: restart it with ./build.sh -T+HotSwap --watch' } }));
        press();
        await settle();
        x.test(! listener.restarting && listener.shown?.data.message === 'The server did not restart: The watch loop has stopped: restart it with ./build.sh -T+HotSwap --watch',
          'a refusal stops the wait and says why in a red banner, got: ' + listener.shown?.data.message);
        x.test(listener.shown?.data.kind === this.DevNoticeKind.ERROR, 'and that banner is an error');
        listener.hide();

        // Waiting for the server: a proxy in front answers 502 while it is down, where a direct server cuts the connection.
        var asks    = [];
        var reloads = 0;
        var health  = [ 200, 502, 502, 200 ];
        var waiter  = this.DevNoticeListener.create({ root: root }, x.createSubContext({ window: {
          setTimeout: f => setTimeout(f, 0),
          fetch:      async url => { asks.push(url); return { ok: health.shift() === 200 }; },
          location:   { reload: () => reloads++ }
        } }));
        await waiter.reloadWhenBack();
        x.test(reloads === 1 && health.length === 0, 'a 502 counts as down: the page reloads at the first 200 after it, not the one before');
        x.test(asks[0] === 'service/health', 'it asks service/health relative to the page, as the other services are, got ' + asks[0]);
        waiter.detach();

        var before = restarts;
        answer = () => Promise.resolve();
        this.DevNotice.create({ id: 'notice-1-7', command: command, kind: this.DevNoticeKind.RESTART }, x).restart();
        await settle();
        x.test(restarts === before + 1, 'Restart server pressed where no listener runs (a DAO browser on devNoticeDAO) still asks the loop');
      }
    }
  ]
});
