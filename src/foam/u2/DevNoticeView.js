/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2',
  name: 'DevNoticeView',
  extends: 'foam.u2.View',

  documentation: `A banner for one foam.core.fs.DevNotice: what happened, and the foam3 command that deals with
    it, one click to copy. It stays until closed or replaced, unlike a toast, because the step it names still has
    to be taken. It floats over the page on purpose, like a toast: shown by foam.u2.DevNoticeListener.`,

  requires: [ 'foam.u2.borders.CopyBorder' ],

  css: `
    << {
      align-items: flex-start;
      background: $backgroundDefault;
      border: 1px solid $borderDefault;
      border-radius: 6px;
      bottom: 1.6rem;
      box-shadow: 0px 10px 15px rgba(0, 0, 0, 0.1), 0px 4px 6px rgba(0, 0, 0, 0.05);
      display: flex;
      gap: 1.2rem;
      max-width: calc(min(100vw, 48rem) - 3.2rem);
      padding: 1.2rem 1.6rem;
      position: fixed;
      right: 1.6rem;
      z-index: $z-toast;
    }
    <<text { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; }
    <<hint { color: $textSecondary; }
    <<command { font-family: monospace; overflow-wrap: anywhere; }
    /* The command is the point of the banner: its copy button shows without hover. */
    << .foam-u2-borders-CopyBorder-copy-button { opacity: 1; }
  `,

  messages: [
    { name: 'RUN_HINT', message: 'Press R in the watch terminal, or run:' }
  ],

  properties: [
    {
      class: 'String',
      name: 'copyText',
      documentation: 'What the copy button copies: the command alone.',
      expression: function(data$command) { return data$command; }
    }
  ],

  methods: [
    function render() {
      this.SUPER();
      var self = this;
      this.addClass()
        .start().addClass(this.myClass('text'))
          .start().addClass('p-semiBold').add(this.data$.dot('message')).end()
          .start().addClass('p', this.myClass('hint')).add(this.RUN_HINT).end()
          .start(this.CopyBorder, { copyText$: this.copyText$, label: this.data.command })
            .start('code').addClass(this.myClass('command')).add(this.data$.dot('command')).end()
          .end()
        .end()
        .tag(this.DISMISS, { data: self });
    }
  ],

  actions: [
    {
      name: 'dismiss',
      label: 'Close',
      code: function() { this.remove(); }
    }
  ]
});
