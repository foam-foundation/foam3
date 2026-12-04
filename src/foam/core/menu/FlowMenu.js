/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.menu',
  name: 'FlowMenu',
  extends: 'foam.core.menu.ViewMenu',

  documentation: 'A menu item which routes to a flow page.',

  imports: [
    'currentMenu?'
  ],

  properties: [
    {
      class: 'Reference',
      of: 'foam.core.reflow.Flow',
      name: 'flow'
    },
    {
      class: 'Enum',
      of: 'foam.core.reflow.FlowMode',
      name: 'flowMode',
      value: 'PRESENTATION_ONLY',
      documentation: `How the flow opens. The default shows the flow with no prompt
        line; CHAT_ONLY adds one, still without the editor.`
    }
  ],

  methods: [
    function select(X, menu) {
      /** Include flowMode in route to preserve the menu's mode. **/
      if ( this.currentMenu?.id === menu.id ) return;
      X.routeTo(menu.id + '?flowMode=' + this.flowMode.name);
    },
    function createView(X) {
      return {
        class: "foam.core.reflow.Console",
        route: this.flow,
        flowMode: this.flowMode
      };
    }
  ]
});
