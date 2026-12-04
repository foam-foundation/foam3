/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2',
  name: 'DevNoticeView',
  extends: 'foam.u2.View',

  documentation: `A banner for one foam.core.fs.DevNotice: what happened, the notice's own actions (Restart server,
    Reload page) and the foam3 command that deals with it, one click to copy, for a terminal or an agent. It stays
    until closed or replaced, unlike a toast, because the step it names still has to be taken. Its edge has the
    colour of its kind. It floats over the page on purpose, like a toast: shown by foam.u2.DevNoticeListener.`,

  requires: [
    'foam.core.fs.DevNotice',
    'foam.u2.borders.CopyBorder'
  ],

  imports: [ 'devNoticeListener?' ],

  css: `
    << {
      align-items: flex-start;
      background: $backgroundDefault;
      border: 1px solid $borderDefault;
      border-left-width: 0.4rem;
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
    <<text { display: flex; flex-direction: column; gap: 0.8rem; min-width: 0; }
    <<hint { color: $textSecondary; }
    <<command { font-family: monospace; overflow-wrap: anywhere; }
    <<actions { display: flex; gap: 0.8rem; }
    /* The command is the point of the banner: its copy button shows without hover. */
    << .foam-u2-borders-CopyBorder-copy-button { opacity: 1; }
  `,

  messages: [
    { name: 'RUN_HINT',   message: 'Press R in the watch terminal, or run:' },
    { name: 'RESTARTING', message: 'Restarting the server. The page reloads when it is back.' }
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
        .style({ 'border-left-color': foam.CSS.returnTokenValue(this.data.kind.color, this.cls_, this.__subContext__) })
        .start().addClass(this.myClass('text'))
          .start().addClass('p-semiBold').add(this.data$.dot('message')).end()
          .start().addClass('p', this.myClass('hint'))
            .show(this.devNoticeListener?.restarting$ ?? false)
            .add(this.RESTARTING)
          .end()
          .start().addClass(this.myClass('actions'))
            .startContext({ data: this.data })
              .add(this.DevNotice.RESTART, this.DevNotice.RELOAD_PAGE)
            .endContext()
          .end()
          .start().show(this.data.command)
            .start().addClass('p', this.myClass('hint')).add(this.RUN_HINT).end()
            .start(this.CopyBorder, { copyText$: this.copyText$, label: this.data.command })
              .start('code').addClass(this.myClass('command')).add(this.data$.dot('command')).end()
            .end()
          .end()
        .end()
        .tag(this.DISMISS, { data: self });
    }
  ],

  actions: [
    {
      name: 'dismiss',
      label: 'Close',
      code: function() {
        if ( this.devNoticeListener ) this.devNoticeListener.hide(this.data.id);
        else this.remove();
      }
    }
  ]
});
