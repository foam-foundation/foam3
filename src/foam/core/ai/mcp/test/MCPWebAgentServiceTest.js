/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  // Same package as MCPWebAgent, so the test can call its protected tool handler.
  package: 'foam.core.ai.mcp',
  name: 'MCPWebAgentServiceTest',
  extends: 'foam.core.test.Test',

  documentation: `service_call and service_getOf against nextDateService, a served service with a
    skeleton: the methods listed, an object and an int argument converted, Date results as
    __Timestamp__ epoch milliseconds, a List result filtered like dao_find, and the refusals: no service.<name>
    permission, a DAO, an unknown method.`,

  javaImports: [
    'com.fasterxml.jackson.databind.ObjectMapper',
    'foam.core.auth.ProxyAuthService',
    'foam.core.boot.CSpec',
    'foam.core.cron.NextDate',
    'foam.core.cron.SimpleIntervalSchedule',
    'foam.dao.MDAO',
    'foam.lang.X',
    'java.util.Date',
    'java.util.List',
    'java.util.Map'
  ],

  javaCode: `
    static final ObjectMapper MAPPER = new ObjectMapper();
    static final long START = 1798761600000L; // 2027-01-01T00:00:00Z
  `,

  methods: [
    {
      name: 'runTest',
      javaCode: `
        try { testToolsListed(x); }
        catch ( Throwable t ) { test(false, "testToolsListed threw: " + t); }
        try { testGetOf(x); }
        catch ( Throwable t ) { test(false, "testGetOf threw: " + t); }
        try { testCall(x); }
        catch ( Throwable t ) { test(false, "testCall threw: " + t); }
        try { testResultsFiltered(x); }
        catch ( Throwable t ) { test(false, "testResultsFiltered threw: " + t); }
        try { testRefusals(x); }
        catch ( Throwable t ) { test(false, "testRefusals threw: " + t); }
      `
    },
    {
      name: 'getContext',
      type: 'X',
      args: 'X x, boolean allowed',
      documentation: 'nextDateService served with a skeleton, userDAO served without one; allowed decides whether the user holds the service.* permissions.',
      javaCode: `
        MDAO cspecs = new MDAO(CSpec.getOwnClassInfo());
        CSpec svc = new CSpec();
        svc.setName("nextDateService");
        svc.setServe(true);
        svc.setAuthenticate(true);
        svc.setBoxClass("foam.core.cron.NextDateServiceSkeleton");
        cspecs.put_(x, svc);
        CSpec dao = new CSpec();
        dao.setName("userDAO");
        dao.setServe(true);
        dao.setAuthenticate(true);
        cspecs.put_(x, dao);

        return x
          .put("AuthenticatedCSpecDAO", cspecs)
          .put("nextDateService", new NextDate())
          .put("auth", new ProxyAuthService() {
            @Override
            public boolean check(X cx, String permission) {
              return allowed && permission.startsWith("service.");
            }
          });
      `
    },
    {
      name: 'call',
      type: 'Object',
      args: 'X x, String tool, Map args',
      documentation: 'Runs the tool and returns its parsed JSON answer.',
      javaCode: `
        Map result = (Map) new MCPWebAgent().handleToolCall(x, Map.of("name", tool, "arguments", args));
        String text = (String) ((Map) ((List) result.get("content")).get(0)).get("text");
        try {
          return MAPPER.readValue(text, Object.class);
        } catch ( Exception e ) {
          throw new RuntimeException(text, e);
        }
      `
    },
    {
      name: 'testToolsListed',
      args: 'X x',
      javaCode: `
        List tools = (List) new MCPWebAgent().handleToolsList(getContext(x, true)).get("tools");
        boolean call = false, getOf = false;
        for ( Object t : tools ) {
          call  |= "service_call".equals(((Map) t).get("name"));
          getOf |= "service_getOf".equals(((Map) t).get("name"));
        }
        test(call && getOf, "tools/list offers service_call and service_getOf");
      `
    },
    {
      name: 'testGetOf',
      args: 'X x',
      javaCode: `
        Map schema = (Map) call(getContext(x, true), "service_getOf", Map.of("service", "nextDateService"));
        test("foam.core.cron.NextDateService".equals(schema.get("interface")), "the interface is named by the skeleton");

        List methods = (List) schema.get("methods");
        Map next = null;
        for ( Object m : methods ) if ( "getNextDates".equals(((Map) m).get("name")) ) next = (Map) m;
        test(next != null, "getNextDates is listed");
        List margs = (List) next.get("args");
        test(margs.size() == 2, "the context argument is left out: " + margs);
        test(Map.of("name", "schedule", "type", "foam.core.cron.SimpleIntervalSchedule").equals(margs.get(0)), "schedule is named and typed: " + margs.get(0));
        test(Map.of("name", "n", "type", "int").equals(margs.get(1)), "n is named and typed: " + margs.get(1));
      `
    },
    {
      name: 'testCall',
      args: 'X x',
      javaCode: `
        X y = getContext(x, true);
        Object answer = call(y, "service_call", Map.of(
          "service", "nextDateService",
          "method",  "getNextDates",
          "args",    Map.of("schedule", Map.of("startDate", START, "repeat", 1), "n", 3)));

        SimpleIntervalSchedule schedule = new SimpleIntervalSchedule();
        schedule.setStartDate(new Date(START));
        schedule.setRepeat(1);
        Date[] expected = new NextDate().getNextDates(y, schedule, 3);

        test(answer instanceof List && ((List) answer).size() == 3, "three dates come back: " + answer);
        // A Date outside an object's property is FOAM's typed {"class":"__Timestamp__","value":ms}.
        boolean same = expected.length == 3;
        for ( int i = 0 ; same && i < 3 ; i++ ) {
          Map date = (Map) ((List) answer).get(i);
          same = "__Timestamp__".equals(date.get("class")) && ((Number) date.get("value")).longValue() == expected[i].getTime();
        }
        test(same, "the dates are the service's own, as __Timestamp__ epoch milliseconds: " + answer);
      `
    },
    {
      name: 'testResultsFiltered',
      args: 'X x',
      documentation: 'A List result is JSON, and a property the user may not read (CSpec.boxClass) is left out, as dao_find leaves it out.',
      javaCode: `
        CSpec spec = new CSpec();
        spec.setName("someService");
        spec.setBoxClass("foam.core.cron.NextDateServiceSkeleton");
        String json = new MCPWebAgent().valueToJSON(getContext(x, true), List.of(spec));
        Object parsed;
        try {
          parsed = MAPPER.readValue(json, Object.class);
        } catch ( Exception e ) {
          throw new RuntimeException(json, e);
        }
        test(parsed instanceof List && ((List) parsed).size() == 1, "a List comes back as a JSON array: " + json);
        Map row = (Map) ((List) parsed).get(0);
        test("someService".equals(row.get("name")), "its object's readable properties are there: " + row);
        test(! row.containsKey("boxClass"), "boxClass needs cspec.ro.boxclass, which the user lacks: " + row);
      `
    },
    {
      name: 'testRefusals',
      args: 'X x',
      javaCode: `
        try {
          call(getContext(x, false), "service_getOf", Map.of("service", "nextDateService"));
          test(false, "a user without service.nextDateService is refused");
        } catch ( foam.core.auth.AuthorizationException e ) {
          test(true, "a user without service.nextDateService is refused");
        }

        try {
          call(getContext(x, true), "service_call", Map.of("service", "userDAO", "method", "find"));
          test(false, "a DAO is refused");
        } catch ( RuntimeException e ) {
          test(e.getMessage().contains("dao_*"), "a DAO is refused with a pointer to the dao_* tools: " + e.getMessage());
        }

        try {
          call(getContext(x, true), "service_call", Map.of("service", "nextDateService", "method", "getClass"));
          test(false, "a method outside the interface is refused");
        } catch ( RuntimeException e ) {
          test(e.getMessage().contains("Method not found"), "a method outside the interface is refused: " + e.getMessage());
        }
      `
    }
  ]
});
