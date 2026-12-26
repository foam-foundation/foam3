/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.example.barns',
  name: 'Gate',

  tableColumns: [ 'name', 'width', 'barnId' ],

  properties: [
    {
      class: 'String',
      name: 'id',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    { class: 'String', name: 'name', required: true },
    { class: 'Double', name: 'width', label: 'Width in metres' },
    {
      class: 'Reference',
      of: 'com.example.barns.Barn',
      name: 'barnId',
      targetDAOKey: 'barnDAO'
    }
  ],

  methods: [
    function toSummary() {
      return this.width > 3 ? this.name + ' (carts)' : this.name;
    }
  ]
});
