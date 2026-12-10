/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow',
  name: 'HeaderView',
  extends: 'foam.u2.View',

  // Without explicit sizes an h4 came out smaller than the body text beside
  // it (1.33em against 1.4em), so a level-4 heading read as a paragraph.
  // Each level takes a step of the app's header ramp, all above body-md
  // (1.4rem): h4 is header-xs, 1.6rem. A theme can override any of these.
  cssTokens: [
    { name: 'color',  value: '$textDefault' },
    { name: 'h1Size', value: '$header-lg' },
    { name: 'h2Size', value: '$header-md' },
    { name: 'h3Size', value: '$header-sm' },
    { name: 'h4Size', value: '$header-xs' }
  ],

  css: `
    << {
      color: $color;
    }
    << h1 {
      font-size: $h1Size;
      margin: 12px 0;
    }
    << h2 {
      font-size: $h2Size;
      margin: 8px 0;
    }
    << h3 {
      font-size: $h3Size;
      margin: 6px 0;
    }
    << h4 {
      font-size: $h4Size;
      margin: 4px 0;
    }
  `,

  methods: [
    function render() {
      this.
        addClass().
        add(this.data.dynamic(function(color, type, text) {
          this.start(type).style({color: color}).add(text).end();
        }));
    }
  ]
});


foam.CLASS({
  package: 'foam.core.reflow',
  name: 'Header',


  sections: [
    {
      name: 'general',
      title: 'General'
    }
  ],

  properties: [
    {
      class: 'String',
      name: 'type',
      section: 'general',
      value: 'h1',
      displayWidth: 10,
      view: { class: 'foam.u2.TextField', choices: [ 'H1', 'H2', 'H3', 'H4', 'B', 'I' ] }
    },
    {
      class: 'String',
      name: 'text',
      section: 'general',
      onKey: true,
      displayWidth: 60
    },
    {
      // Left empty, the heading takes the theme's text colour, so it stays
      // readable on a dark theme. Set it only to pick a colour on purpose.
      class: 'Color',
      name: 'color',
      section: 'general'
    }
  ],

  methods: [
    function toSummary() { return ( this.type + ' ' + this.text ).trim(); },

    function addToE(e) {
      e.tag(foam.core.reflow.HeaderView, {data: this});
    }
  ]
});
