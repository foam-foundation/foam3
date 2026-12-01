/**
 * @license
 * Copyright 2019 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2',
  name: 'CitationView',
  extends: 'foam.u2.View',

  axioms: [
    foam.pattern.Faceted.create({inherit: true})
  ],

  cssTokens: [
    {
      name: 'padding',
      value: '4px 8px'
    }
  ],

  css: `
    <<rw {
      padding: $padding;
      color: $textDefault;
      transition: all 0.2s ease;
    }

    <<rw:hover:not([disabled]) {
      background: $backgroundBrandTertiary;
      cursor: pointer;
    }
  `,

  properties: [
    {
      class: 'Class',
      name: 'of'
    }
  ],

  methods: [
    function init() {
      this.enableClass(this.myClass('rw'), this.mode$.map(m => m === foam.u2.DisplayMode.RW))
    },

    function render() {
      this.SUPER();
      // deep() reruns getSummary() when data is replaced and when a property
      // inside it changes; a Promise from getSummary() is shown once resolved.
      this
        .addClass('p', this.myClass('row'))
        .add(this.onDetach(this.data$.deep().map(d => d && this.getSummary(d))));
    },

    function getSummary(data) {
      return data.toSummary?.();
    }
  ]
});
