/**
 * @license
 * Copyright 2020 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.layout',
  name: 'MDCitationView',
  extends: 'foam.u2.View',

  axioms: [
    foam.pattern.Faceted.create()
  ],

  properties: [
    {
      class: 'Class',
      name: 'of'
    }
  ],

  methods: [
   function render() {
      this.SUPER();
      // deep() reruns toSummary() when data is replaced and when a property
      // inside it changes.
      this.add(this.onDetach(this.data$.deep().map(d => d && d.toSummary())));
    }
  ]
});
