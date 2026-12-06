/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.ai',
  name: 'ChatBubbleView',
  extends: 'foam.u2.View',

  documentation: `
    Read-only chat message drawn as a rounded bubble, the way an LLM chat
    window shows each turn. The bubble is at most two thirds of the row wide
    and wraps onto as many lines as the text needs, keeping the line breaks
    the text already has. The bottom corner on the aligned side is almost
    square, so the bubble reads as a speech bubble pointing at its speaker.

    Set align to 'right' (the default) for what the user asked, e.g. the
    question given to the Agent command, or 'left' for the reply.
  `,

  css: `
    << {
      display: flex;
      justify-content: flex-end;
      width: 100%;
      box-sizing: border-box;
      padding: 4px 8px;
    }
    <<left {
      justify-content: flex-start;
    }
    <<bubble {
      max-width: 66.67%;
      box-sizing: border-box;
      padding: 8px 14px;
      border-radius: 16px 16px 4px 16px;
      background: $primary50;
      color: $textDefault;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    /* The near-square corner is the speech bubble's tail, so it sits on the
       side the bubble is aligned to: bottom right by default, bottom left
       when align is 'left'. */
    <<left <<bubble {
      background: $backgroundTertiary;
      border-radius: 16px 16px 16px 4px;
    }
  `,

  properties: [
    {
      class: 'String',
      name: 'data'
    },
    {
      class: 'String',
      name: 'align',
      documentation: "Which side of the row the bubble sits on: 'right' or 'left'.",
      value: 'right',
      view: { class: 'foam.u2.view.ChoiceView', choices: [ 'left', 'right' ] }
    }
  ],

  methods: [
    function render() {
      this
        .addClass()
        .enableClass(this.myClass('left'), this.align$.map(a => a === 'left'))
        .start()
          .addClass(this.myClass('bubble'))
          .add(this.data$)
        .end();
    }
  ]
});
