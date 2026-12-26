/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.example.farm',
  name: 'Visit',

  documentation: 'A visit of the vet, and the signs that the vet checked.',

  tableColumns: [ 'note', 'created' ],

  properties: [
    {
      class: 'String',
      name: 'id',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      class: 'String',
      name: 'note',
      view: { class: 'foam.u2.tag.TextArea', rows: 3 }
    },
    {
      class: 'DateTime',
      name: 'created',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    }
  ],

  methods: [
    function toSummary() { return this.note; }
  ]
});

foam.RELATIONSHIP({
  sourceModel: 'com.example.farm.Visit',
  targetModel: 'com.example.farm.Sign',
  forwardName: 'signs',
  inverseName: 'visits',
  cardinality: '*:*',
  targetDAOKey: 'signDAO',
  sourceDAOKey: 'visitDAO'
});
