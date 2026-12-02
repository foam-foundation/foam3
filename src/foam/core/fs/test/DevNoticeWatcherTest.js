/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.fs.test',
  name: 'DevNoticeWatcherTest',
  extends: 'foam.core.fs.test.WatcherTestBase',

  javaImports: [
    'foam.core.fs.DevNotice',
    'foam.core.fs.DevNoticeWatcher',
    'foam.dao.MDAO',
    'foam.lang.X',
    'java.nio.file.Files',
    'java.nio.file.Path'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        Path dir = null;
        try {
          dir = Files.createTempDirectory("devnotice");
          MDAO dao = new MDAO(DevNotice.getOwnClassInfo());
          X    sx  = x.put("devNoticeDAO", dao);

          DevNoticeWatcher w = new DevNoticeWatcher.Builder(sx)
            .setWatchDir(dir.toString())
            .setPollInterval(50)
            .build();
          // The loop writes the clear after a restart, often before the new server's watcher takes its first look.
          Files.writeString(dir.resolve("clear-7-0"), "");
          Thread t = startWatcher(sx, w);
          try {
            // Once the file from before the start is read, the baseline scan is done and the loop is ticking.
            test(await(() -> dao.find("clear-7-0") != null, 2000), "a file already there when the watcher starts is read too");

            final Path d = dir;
            Files.writeString(dir.resolve("notice-7-1.tmp"), "restart needed (half written)\\n");
            Files.writeString(dir.resolve("notice-7-2"), "restart needed (new or removed fields or methods in Issue)\\n./build.sh -T+HotSwap hotRestart\\n");
            test(await(() -> dao.find("notice-7-2") != null, 2000), "a notice file becomes a DevNotice named by the file");
            DevNotice n = (DevNotice) dao.find("notice-7-2");
            test(n != null && "restart needed (new or removed fields or methods in Issue)".equals(n.getMessage()), "its first line is the message");
            test(n != null && "./build.sh -T+HotSwap hotRestart".equals(n.getCommand()), "its second line is the command");
            test(n != null && ! n.getClears(), "a notice does not clear");
            test(await(() -> ! Files.exists(d.resolve("notice-7-2")), 2000), "the file is deleted once read");
            test(dao.find("notice-7-1.tmp") == null && Files.exists(dir.resolve("notice-7-1.tmp")), "a .tmp file (being written) is never read");

            Files.writeString(dir.resolve("clear-7-3"), "");
            test(await(() -> dao.find("clear-7-3") != null, 2000), "an empty clear- file becomes a notice");
            DevNotice c = (DevNotice) dao.find("clear-7-3");
            test(c != null && c.getClears(), "that clears the banner");
          } finally {
            stopWatcher(w, t, 2000);
          }

          String before = System.getProperty("foam.devnotice.dir");
          try {
            System.setProperty("foam.devnotice.dir", dir.toString());
            test(dir.toString().equals(new DevNoticeWatcher.Builder(sx).build().getWatchDir()), "the folder comes from the foam.devnotice.dir system property the watch loop sets");
            System.clearProperty("foam.devnotice.dir");
            DevNoticeWatcher off = new DevNoticeWatcher.Builder(sx).build();
            off.start();
            test(! off.getRunning().get(), "without foam.devnotice.dir it does not run");
          } finally {
            if ( before == null ) System.clearProperty("foam.devnotice.dir"); else System.setProperty("foam.devnotice.dir", before);
          }
        } catch ( Exception e ) {
          throw new RuntimeException(e);
        } finally {
          if ( dir != null ) deleteTree(dir);
        }
      `
    }
  ]
});
