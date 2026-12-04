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
      class: 'String',
      name: 'flowMode',
      value: 'PRESENTATION_ONLY',
      documentation: `How the flow opens, a foam.core.reflow.FlowMode name. The default
        shows the flow with no prompt line; CHAT opens it with the prompt line, for a
        page where the user talks to an agent.`
    }
  ],

  methods: [
    function select(X, menu) {
      /** Include flowMode in route to preserve the menu's mode. **/
      if ( this.currentMenu?.id === menu.id ) return;
      X.routeTo(menu.id + '?flowMode=' + this.flowMode);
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
