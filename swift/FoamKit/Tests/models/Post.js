/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.ENUM({
  package: 'com.example.farm',
  name: 'Wood',

  values: [
    { name: 'CEDAR', label: 'Cedar' },
    { name: 'OTHER', label: 'Other' }
  ]
});

foam.CLASS({
  package: 'com.example.farm',
  name: 'Fence',

  properties: [
    { class: 'String', name: 'id' },
    { class: 'String', name: 'name' }
  ]
});

foam.CLASS({
  package: 'com.example.farm',
  name: 'Post',

  tableColumns: [ 'ordinal', 'height', 'type', 'text' ],

  properties: [
    {
      class: 'String',
      name: 'id',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    { class: 'Int', name: 'ordinal' },
    { class: 'Int', name: 'height' },
    {
      class: 'Enum',
      of: 'com.example.farm.Wood',
      name: 'type',
      value: 'OTHER'
    },
    {
      class: 'String',
      name: 'text',
      view: { class: 'foam.u2.tag.TextArea', rows: 4 }
    },
    { class: 'String', name: 'paintedNumber' },
    {
      class: 'Reference',
      of: 'com.example.farm.Fence',
      name: 'fenceId',
      targetDAOKey: 'fenceDAO'
    }
  ],

  methods: [
    function toSummary() {
      return '#' + (this.paintedNumber || this.id) + ' ' + this.type.label;
    }
  ]
});

foam.RELATIONSHIP({
  sourceModel: 'com.example.farm.Fence',
  targetModel: 'com.example.farm.Post',
  forwardName: 'posts',
  inverseName: 'fenceId',
  targetDAOKey: 'postDAO',
  sourceDAOKey: 'fenceDAO',
  oneWay: true
});
