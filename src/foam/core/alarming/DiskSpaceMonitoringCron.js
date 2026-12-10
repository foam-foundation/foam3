/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.alarming',
  name: 'DiskSpaceMonitoringCron',
  documentation: `
    Cronjob to monitor disk space. Over the threshold it raises an ERROR alarm
    per volume; under it, an INFO record clears that alarm.
  `,

  implements: [
    'foam.lang.ContextAgent',
    'foam.lang.ContextAware'
  ],

  javaImports: [
    'foam.core.er.EventRecord',
    'foam.core.fs.FileSystemStorage',
    'foam.core.logger.Loggers',
    'foam.dao.DAO',
    'foam.log.LogLevel',
    'foam.util.SafetyUtil',
    'java.io.IOException',
    'java.nio.file.Files',
    'java.nio.file.FileStore',
    'java.nio.file.Path',
    'java.nio.file.Paths',
    'java.util.ArrayList',
    'java.util.HashSet',
    'java.util.List',
    'java.util.Set',
    'static foam.mlang.MLang.*'
  ],

  constants: [
    { name: 'EVENT', type: 'String', value: 'disk-space-monitor' }
  ],

  properties: [
    {
      class: 'Double',
      name: 'thresholdPercent',
      documentation: 'Disk usage percentage threshold to trigger alarm',
      value: 90
    },
    {
      class: 'String',
      name: 'path',
      documentation: 'Path whose volume to check. Empty checks the journal directory and its largefiles link.'
    }
  ],

  methods: [
    {
      name: 'execute',
      javaCode: `
        List<Path> paths = new ArrayList<>();
        if ( ! SafetyUtil.isEmpty(getPath()) ) {
          paths.add(Paths.get(getPath()));
        } else {
          FileSystemStorage storage = (FileSystemStorage) x.get(FileSystemStorage.class);
          paths.add(storage.get("").toPath());
          Path largefiles = storage.get("largefiles").toPath();
          if ( Files.exists(largefiles) ) paths.add(largefiles);
        }

        String         host     = System.getProperty("hostname", "localhost");
        DAO            erDAO    = (DAO) x.get("eventRecordDAO");
        DAO            alarmDAO = (DAO) x.get("localAlarmDAO");
        Set<FileStore> checked  = new HashSet<>();
        for ( Path path : paths ) {
          try {
            FileStore store = Files.getFileStore(path);
            if ( ! checked.add(store) ) continue;

            double total       = (double) store.getTotalSpace();
            double free        = (double) store.getUnallocatedSpace();
            double percentUsed = ((total - free) / total) * 100.0;

            if ( percentUsed > getThresholdPercent() ) {
              String note = String.format("Disk usage at %.2f%% exceeds threshold of %.2f%% on %s:%s", percentUsed, getThresholdPercent(), host, path);
              erDAO.put(new EventRecord(x, this, EVENT, path.toString(), null, note, LogLevel.ERROR, null));
              continue;
            }

            String note = String.format("Disk space usage check passed on %s:%s. Percentage used: %.2f%%, Alarm threshold: %.2f%%", host, path, percentUsed, getThresholdPercent());
            Loggers.logger(x, this).info(note);

            // Only a raised alarm needs the INFO record, so a healthy disk adds no row each run.
            EventRecord clear = new EventRecord(x, this, EVENT, path.toString(), null, note, LogLevel.INFO, null);
            if ( alarmDAO.find(AND(EQ(Alarm.NAME, clear.alarmSummary()), EQ(Alarm.IS_ACTIVE, true))) != null ) {
              erDAO.put(clear);
            }
          } catch (IOException e) {
            String note = String.format("Unable to check disk space usage for path: %s - %s", path, e.getMessage());
            Loggers.logger(x, this).error(note, e);
            throw new RuntimeException(note);
          }
        }
      `
    }
  ]
})
