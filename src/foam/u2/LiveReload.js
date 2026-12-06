/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2',
  name: 'LiveReload',

  documentation: `What a source run adds to a page: foam.u2.DevNoticeListener for the notices of the watch loop
    (./build.sh -T+HotSwap --watch), then foam.u2.ViewReloader for .js edits without a page reload, created in
    the listener's context so it can show what it could not do. Each starts only when the server serves its DAO.
    Built under dev&web, so the ApplicationController looks it up with maybeLookup.`,

  requires: [
    'foam.u2.DevNoticeListener',
    'foam.u2.ViewReloader'
  ],

  imports: [
    'devNoticeDAO?',
    'sourceChangeDAO?'
  ],

  properties: [
    {
      name: 'root',
      documentation: 'The element the banners show on and whose views are rebuilt.'
    }
  ],

  methods: [
    function init() {
      this.SUPER();
      var x = this.__subContext__;
      if ( this.devNoticeDAO ) {
        var listener = this.DevNoticeListener.create({ root: this.root }, x);
        this.onDetach(listener);
        x = listener.__subContext__;
      }
      if ( this.sourceChangeDAO ) this.onDetach(this.ViewReloader.create({ root: this.root }, x));
    }
  ]
});
