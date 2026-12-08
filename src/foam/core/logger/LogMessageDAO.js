/**
 * @license
 * Copyright 2020 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.logger',
  name: 'LogMessageDAO',
  extends: 'foam.dao.ProxyDAO',

  documentation: `Logger decorator which adds static properties to each log message`,

  javaImports: [
    'foam.lang.FObject',
    'foam.lang.PropertyInfo',
    'foam.dao.DAO',
    'foam.dao.ArraySink',
    'foam.dao.Sink',
    'foam.dao.NullDAO',
    'foam.log.LogLevel',
    'foam.mlang.predicate.*',
    'foam.mlang.Expr',
    'static foam.mlang.MLang.TRUE',
    'foam.core.auth.Subject',
    'foam.core.auth.User'
  ],

  properties: [
    {
      name: 'hostname',
      class: 'String',
      javaFactory: `
      String hostname = System.getProperty("hostname", "localhost");
      if ( "localhost".equals(hostname) ) {
        hostname = System.getProperty("user.name");
      }
      return hostname;
      `
    }
  ],

  javaCode: `
    protected final java.util.concurrent.atomic.AtomicLong seq_ = new java.util.concurrent.atomic.AtomicLong();
  `,

  methods: [
    {
      name: 'put_',
      javaCode: `
      LogMessage lm = (LogMessage) obj;
      lm.setCreated(System.currentTimeMillis());
      lm.setSeq(seq_.incrementAndGet());
      lm.setHostname(getHostname());
      Subject subject = (Subject) x.get("subject");
      if( subject != null ) {
        User user = subject.getUser();
        if ( user != null ) {
          lm.setCreatedBy(user.getId());
        }
        User realUser = subject.getRealUser();
        if ( realUser != null ) {
          lm.setCreatedByAgent(realUser.getId());
        }
      }
      return getDelegate().put_(x, lm);
      `
    }
  ]
});
