/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2',
  name: 'DevNoticeListener',

  documentation: `Shows each notice the watch loop sends (devNoticeDAO, the 'live' deployment journal) as a
    foam.u2.DevNoticeView on root, one at a time: a new notice replaces the shown one, and a notice with clears
    (sent after a restart) removes it. Created beside foam.u2.ViewReloader by the ApplicationController, in dev
    and test builds only.`,

  requires: [ 'foam.u2.DevNoticeView' ],

  imports: [ 'devNoticeDAO' ],

  properties: [
    {
      name: 'root',
      documentation: 'The element the banner is added to: the ApplicationController.'
    },
    {
      name: 'shown',
      documentation: 'The banner on screen, or null.'
    }
  ],

  methods: [
    function init() {
      this.SUPER();
      this.onDetach(this.devNoticeDAO.listen(this.onNotice));
    }
  ],

  listeners: [
    function onNotice(op, notice) {
      /* FnSink shape from dao.listen(fn): (op, obj, sub). */
      if ( op !== 'put' ) return;
      if ( this.shown ) this.shown.remove();
      this.shown = notice.clears ? null : this.DevNoticeView.create({ data: notice }, this.__subContext__);
      if ( this.shown ) this.root.add(this.shown);
    }
  ]
});
