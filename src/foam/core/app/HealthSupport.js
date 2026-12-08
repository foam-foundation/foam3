/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.app',
  name: 'HealthSupport',

  documentation: ``,
  axioms: [
    foam.pattern.Singleton.create()
  ],

  javaImports: [
    'foam.core.app.AppConfig',
    'foam.core.logger.StdoutLogger',
    'foam.dao.DAO',
    'foam.lang.X'
  ],

  methods: [
    {
      name: 'getLocalHealth',
      args: 'X x',
      type: 'Health',
      javaCode: `
      String hostname = System.getProperty("hostname", "localhost");
      if ( "localhost".equals(hostname) ) {
        hostname = System.getProperty("user.name");
      }
      Health health = getHealth(x, hostname);
      if ( health == null ) {
        AppConfig appConfig = (AppConfig) x.get("appConfig");
        health = (Health) x.get("Health");
        if ( ! health.getId().equals(new HealthId(hostname, appConfig.getName())) ) {
          health = null;
        }
      }
      return health;
      `
    },
    {
      name: 'getHealth',
      args: 'X x, String hostname',
      type: 'Health',
      javaCode: `
      AppConfig appConfig = (AppConfig) x.get("appConfig");
      HealthId id = new HealthId(hostname, appConfig.getName());
      Health health = (Health) ((DAO) x.get("healthDAO")).find(id);
      if ( health == null ) {
        // Not Loggers.logger: SAF calls this for each put, so a log DAO with SAF on would log forever.
        StdoutLogger.instance().debug("HealthSupport", "Health not found", id);
      }
      return health;
      `
    }
  ]
});
