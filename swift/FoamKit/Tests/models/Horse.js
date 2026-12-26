/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.example.farm',
  name: 'Horse',

  documentation: 'A horse. The server numbers its id.',

  tableColumns: [ 'name', 'otherNames' ],

  properties: [
    {
      class: 'Long',
      name: 'id',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    { class: 'String', name: 'name' },
    { class: 'StringArray', name: 'otherNames' }
  ],

  methods: [
    function toSummary() { return this.name; }
  ]
});
