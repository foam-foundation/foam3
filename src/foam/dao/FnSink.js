/**
 * @license
 * Copyright 2016 Google Inc. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao',
  name: 'FnSink',
  implements: [ 'foam.dao.Sink' ],

  documentation: `
    Converts all sink events to call to a single function.
    Used internally when you do dao.listen(function).
  `,

  properties: [
    {
      name: 'fn',
    }
  ],

  methods: [
    {
      name: 'put',
      code: function(obj, s) { this.fn('put', obj, s); }
    },
    {
      name: 'remove',
      code: function(obj, s) { this.fn('remove', obj, s); }
    },
    function eof() { this.fn('eof'); },
    {
      name: 'reset',
      code: function(s) { this.fn('reset', s); }
    }
  ]
});
