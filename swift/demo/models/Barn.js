/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.example.barns',
  name: 'Barn',

  requires: [ 'com.example.barns.BarnState' ],

  tableColumns: [ 'name', 'town', 'state', 'freeStalls' ],
  searchColumns: [ 'name', 'town' ],

  sections: [
    { name: 'horsesInside', title: 'Horses', order: 2 },
    { name: 'place',        title: 'Place',  order: 1 },
    { name: 'closing',      title: 'Closed', order: 3,
      isAvailable: function(state) { return state === this.BarnState.CLOSED; } }
  ],

  messages: [
    { name: 'TOO_MANY', message: 'There are more horses than stalls.' }
  ],

  properties: [
    {
      class: 'String',
      name: 'id',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      class: 'String',
      name: 'name',
      label: 'Name on the sign',
      required: true,
      maxLength: 40,
      section: 'place',
      order: 1
    },
    { class: 'String', name: 'town', section: 'place', order: 2 },
    {
      class: 'FObjectProperty',
      of: 'com.example.barns.Address',
      name: 'address',
      section: 'place',
      order: 3
    },
    {
      class: 'Enum',
      of: 'com.example.barns.BarnState',
      name: 'state',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO',
      section: 'place',
      order: 4
    },

    {
      class: 'Int',
      name: 'stalls',
      min: 0,
      max: 60,
      section: 'horsesInside',
      order: 1
    },
    {
      class: 'Int',
      name: 'horses',
      section: 'horsesInside',
      order: 2,
      validateObj: function(horses, stalls) {
        return horses > stalls ? this.TOO_MANY : '';
      }
    },
    {
      class: 'Int',
      name: 'freeStalls',
      section: 'horsesInside',
      order: 3,
      transient: true,
      expression: function(stalls, horses) { return stalls - horses; }
    },

    {
      class: 'String',
      name: 'reason',
      section: 'closing',
      view: { class: 'foam.u2.tag.TextArea', rows: 3 }
    },
    { class: 'FObjectArray', of: 'com.example.barns.Repair', name: 'repairs' },
    { class: 'String', name: 'vetNotes', readPermissionRequired: true }
  ],

  methods: [
    function toSummary() { return this.name; }
  ],

  actions: [
    {
      name: 'close',
      label: 'Close the barn',
      isAvailable: function(state) { return state === this.BarnState.OPEN; },
      confirmationRequired: function() { return true; },
      code: function() { this.state = this.BarnState.CLOSED; },
      swiftCode: 'data.state = .CLOSED'
    },
    {
      name: 'open',
      label: 'Open the barn',
      isAvailable: function(state) { return state === this.BarnState.CLOSED; },
      code: function() { this.state = this.BarnState.OPEN; },
      swiftCode: 'data.state = .OPEN; data.reason = ""'
    },
    {
      name: 'printSign',
      code: function() { window.print(); }
    }
  ]
});

foam.RELATIONSHIP({
  sourceModel: 'com.example.barns.Barn',
  targetModel: 'com.example.barns.Gate',
  forwardName: 'gates',
  inverseName: 'barnId',
  targetDAOKey: 'gateDAO',
  sourceDAOKey: 'barnDAO',
  oneWay: true
});
