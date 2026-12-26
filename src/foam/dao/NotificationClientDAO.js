/**
 * @license
 * Copyright 2020 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao',
  name: 'NotificationClientDAO',
  extends: 'foam.dao.BaseNotificationClientDAO',

  documentation: `NotificationClientDAO is a send and forget DAO, not waiting on a response like the ClientDAO.`,

  requires: [
    'foam.box.SkeletonBox',
    'foam.lang.Serializable',
    'foam.dao.ArraySink'
  ],

  methods: [
    {
      name: 'put_',
      code:     function put_(x, obj) {
        return this.SUPER(null, obj);
      },
      javaCode: `
      return super.put_(null, obj);
      `
    },
    {
      name: 'remove_',
      code: function remove_(x, obj) {
        return this.SUPER(null, obj);
      },
      javaCode: `
      return super.remove_(null, obj);
      `
    },
    {
      name: 'find_',
      code:     function find_(x, key) {
        return null;
      },
      javaCode: 'throw new UnsupportedOperationException();'
    },
    {
      name: 'select_',
      code: function select_(x, sink, skip, limit, order, predicate) {
        sink && sink.eof;
        return sink;
      },
      javaCode: 'throw new UnsupportedOperationException();'
    },
    {
      name: 'removeAll_',
      code: function removeAll_(x, skip, limit, order, predicate) {
        if ( predicate === foam.mlang.predicate.True.create() ) predicate = null;
        if ( ! skip ) skip = 0;
        if ( foam.Undefined.isInstance(limit) ) limit = Number.MAX_SAFE_INTEGER;

        return this.SUPER(null, skip, limit, order, predicate);
      },
      javaCode: 'super.removeAll_(null, skip, limit, order, predicate);'
    },
    {
      name: 'cmd_',
      code:     function cmd_(x, obj) {
        return this.SUPER(null, obj);
      },
      javaCode: 'return super.cmd_(null, obj);'
    },
    // TODO/REVIEW: ?
    // {
    //   name: 'listen_',
    //   code: function listen_(x, sink, predicate) {
    //     this.SUPER(null, sink, predicate);
    //     return foam.lang.FObject.create();
    //   },
    //   javaCode: `super.listen_(null, sink, predicate);`,
    // },
  ]
});
