/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.example.farm',
  name: 'Sign',

  documentation: 'A sign that hangs in a barn.',

  tableColumns: [ 'label', 'kind', 'description' ],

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
      required: true
    },
    {
      class: 'Enum',
      of: 'com.example.farm.Kind',
      name: 'kind',
      value: 'CONCEPT'
    },
    { class: 'String', name: 'label', required: true, maxLength: 80 },
    { class: 'String', name: 'description' },
    {
      class: 'DateTime',
      name: 'created',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    }
  ],

  methods: [
    function toSummary() { return this.label; }
  ]
});
