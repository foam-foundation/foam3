/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.alarming.test',
  name: 'DiskSpaceMonitoringAgentTest',
  extends: 'foam.core.test.Test',
  documentation: 'DiskSpaceMonitoringAgent raises an alarm on the journal volume over the threshold and clears it under',

  javaImports: [
    'foam.core.alarming.Alarm',
    'foam.core.alarming.DiskSpaceMonitoringAgent',
    'foam.core.er.EventRecord',
    'foam.core.fs.FileSystemStorage',
    'foam.dao.DAO',
    'foam.log.LogLevel',
    'static foam.mlang.MLang.EQ'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        DAO    alarmDAO = (DAO) x.get("localAlarmDAO");
        String path     = ((FileSystemStorage) x.get(FileSystemStorage.class)).get("").toPath().toString();
        DiskSpaceMonitoringAgent agent = new DiskSpaceMonitoringAgent.Builder(x).build();
        String name = new EventRecord(x, agent, DiskSpaceMonitoringAgent.EVENT, path, null, "", LogLevel.INFO, null).alarmSummary();

        agent.setThresholdPercent(0);
        agent.execute(x);
        Alarm alarm = (Alarm) alarmDAO.find(EQ(Alarm.NAME, name));
        test(alarm != null && alarm.getIsActive(), "usage over the threshold raises an alarm on the journal volume " + path);
        test(alarm != null && alarm.getSeverity() == LogLevel.ERROR, "the alarm is ERROR, so it notifies");
        String host = System.getProperty("hostname", "localhost");
        test(alarm != null && alarm.getNote().contains(host + ":" + path), "the note names the host and path, found: " + (alarm == null ? null : alarm.getNote()));

        agent.setThresholdPercent(100);
        agent.execute(x);
        alarm = (Alarm) alarmDAO.find(EQ(Alarm.NAME, name));
        test(alarm != null && ! alarm.getIsActive(), "usage under the threshold clears the alarm");
      `
    }
  ]
});
