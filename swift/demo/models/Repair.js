/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.example.barns',
  name: 'Repair',

  properties: [
    { class: 'String', name: 'what', required: true },
    { class: 'Date', name: 'day' }
  ],

  methods: [
    function toSummary() { return this.what; }
  ]
});
