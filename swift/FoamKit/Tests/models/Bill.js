/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.example.farm',
  name: 'BillLine',

  documentation: 'One thing that was bought.',

  properties: [
    { class: 'String', name: 'what', factory: function() { return 'Hay'; } },
    { class: 'Int', name: 'count' }
  ]
});

foam.CLASS({
  package: 'com.example.farm',
  name: 'Bill',

  documentation: 'What a barn has to pay. A new one starts with some values.',

  requires: [ 'com.example.farm.Wood' ],

  tableColumns: [ 'title', 'day', 'price' ],

  properties: [
    {
      class: 'String',
      name: 'id',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      class: 'String',
      name: 'title',
      required: true,
      factory: function() { return 'Bill for ' + this.payer; }
    },
    { class: 'String', name: 'payer', factory: function() { return 'Dana'; } },
    { class: 'Date', name: 'day', factory: function() { return new Date(); } },
    {
      class: 'Enum',
      of: 'com.example.farm.Wood',
      name: 'wood',
      factory: function() { return this.Wood.OTHER; }
    },
    {
      class: 'Reference',
      of: 'com.example.farm.Barn',
      name: 'barnId',
      targetDAOKey: 'barnDAO',
      factory: function() { return 'south'; }
    },
    {
      class: 'String',
      name: 'broken',
      factory: function() { return this.wood.label.none.at; }
    },
    {
      class: 'Reference',
      of: 'foam.lang.Currency',
      name: 'currency',
      targetDAOKey: 'currencyDAO'
    },
    {
      class: 'UnitValue',
      name: 'price',
      unitPropName: 'currency',
      min: 0,
      max: 1000000
    },
    { class: 'FObjectArray', of: 'com.example.farm.BillLine', name: 'lines' }
  ],

  methods: [
    function toSummary() { return this.title; }
  ]
});

foam.RELATIONSHIP({
  sourceModel: 'com.example.farm.Barn',
  targetModel: 'com.example.farm.Bill',
  forwardName: 'bills',
  inverseName: 'barnId',
  targetDAOKey: 'billDAO',
  sourceDAOKey: 'barnDAO',
  oneWay: true,
  sourceProperty: { hidden: true }
});
