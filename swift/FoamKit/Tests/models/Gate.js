/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.example.farm',
  name: 'Gate',

  tableColumns: [ 'name', 'barnId' ],

  properties: [
    {
      class: 'String',
      name: 'id',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      class: 'Reference',
      of: 'com.example.farm.Barn',
      name: 'barnId',
      targetDAOKey: 'barnDAO',
      updateVisibility: 'RO',
      required: true
    },
    { class: 'String', name: 'name', required: true },
    {
      class: 'DateTime',
      name: 'created',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    }
  ],

  methods: [
    function toSummary() { return this.name; }
  ]
});

foam.RELATIONSHIP({
  sourceModel: 'com.example.farm.Barn',
  targetModel: 'com.example.farm.Gate',
  forwardName: 'gates',
  inverseName: 'barnId',
  targetDAOKey: 'gateDAO',
  sourceDAOKey: 'barnDAO',
  oneWay: true
});
