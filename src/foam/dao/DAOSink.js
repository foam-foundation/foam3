/**
 * @license
 * Copyright 2016 Google Inc. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao',
  name: 'DAOSink',

  implements: [ 'foam.dao.Sink' ],

  properties: [
    { class: 'foam.dao.DAOProperty', name: 'dao' },
  ],

  methods: [
    {
      name: 'put',
      code: function(o) { this.dao.put(o); },
      javaCode: `getDao().put((foam.lang.FObject) obj);`
    },
    {
      name: 'remove',
      code: function(o) { this.dao.remove(o); },
      javaCode: `getDao().remove((foam.lang.FObject) obj);`
    },
    {
      name: 'eof',
      code: function() {},
      javaCode: `// NOOP`
    },
    {
      name: 'reset',
      code: function() { this.dao.removeAll(); },
      javaCode: `getDao().removeAll();`,
    }
  ]
});
