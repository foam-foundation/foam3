/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'com.example.barns',
  name: 'Address',

  properties: [
    { class: 'String', name: 'street' },
    { class: 'String', name: 'postalCode', maxLength: 7 }
  ],

  methods: [
    function toSummary() { return this.street || this.postalCode; }
  ]
});
