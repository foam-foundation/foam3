/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.test',
  name: 'DevNoticeViewTest',
  extends: 'foam.core.test.JSTest',

  documentation: `DevNoticeListener shows one DevNoticeView per notice from devNoticeDAO: the message, the
    command in a CopyBorder whose button shows without hover, a close action; a new notice replaces the shown
    one, and a notice with clears removes it.`,

  requires: [ 'foam.core.fs.DevNotice', 'foam.u2.DevNoticeListener' ],

  methods: [
    {
      name: 'runTest',
      code: async function(x) {
        x = x.createSubContext({ devNoticeDAO: foam.dao.MDAO.create({ of: 'foam.core.fs.DevNotice' }, x) });
        var root = foam.u2.Element.create(null, x);
        root.write();
        var listener = this.DevNoticeListener.create({ root: root }, x);
        var banners  = () => Array.from(root.el_().querySelectorAll('.foam-u2-DevNoticeView'));
        var command  = './build.sh -T+HotSwap hotRestart';

        await x.devNoticeDAO.put(this.DevNotice.create({ id: 'notice-1-1', message: 'restart needed (new or removed fields or methods in Issue)', command: command }, x));
        var b = banners();
        x.test(b.length === 1, 'a notice shows one banner, got ' + b.length);
        x.test(b[0] && b[0].innerText.includes('restart needed (new or removed fields or methods in Issue)'), 'the banner shows the reason');
        var border = b[0] && b[0].querySelector('.foam-u2-borders-CopyBorder');
        x.test(border && border.innerText.includes(command), 'the command sits in a copy border');
        x.test(listener.shown && listener.shown.copyText === command, 'the copy button copies exactly the command');
        var button = border && border.querySelector('.foam-u2-borders-CopyBorder-copy-button');
        x.test(button && getComputedStyle(button).opacity === '1', 'the copy button shows without hover');

        await x.devNoticeDAO.put(this.DevNotice.create({ id: 'notice-1-2', message: 'restart needed (pom.js or a journal changed)', command: command }, x));
        b = banners();
        x.test(b.length === 1 && b[0].innerText.includes('pom.js or a journal changed'), 'a second notice replaces the first: one banner');

        listener.shown.dismiss();
        x.test(banners().length === 0, 'dismiss (the close button) removes the banner');

        await x.devNoticeDAO.put(this.DevNotice.create({ id: 'notice-1-3', message: 'restart needed (x)', command: command }, x));
        await x.devNoticeDAO.put(this.DevNotice.create({ id: 'clear-1-4', clears: true }, x));
        x.test(banners().length === 0, 'a clears notice (after a restart) removes the banner');
      }
    }
  ]
});
