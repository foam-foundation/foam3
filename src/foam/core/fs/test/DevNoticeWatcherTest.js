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
    'foam.core.fs.DevNoticeKind',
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
          // The loop empties the folder before it starts a server, so a file there at start is fresh and is read.
          Files.writeString(dir.resolve("notice-7-0"), "restart needed (from before the start)\\n");
          Thread t = startWatcher(sx, w);
          try {
            // Once the file from before the start is read, the baseline scan is done and the loop is ticking.
            test(await(() -> dao.find("notice-7-0") != null, 2000), "a file already there when the watcher starts is read too");

            final Path d = dir;
            Files.writeString(dir.resolve("notice-7-1.tmp"), "restart needed (half written)\\n");
            Files.writeString(dir.resolve("notice-7-2"), "restart needed (new or removed static fields in Issue)\\n./build.sh -T+HotSwap hotRestart\\n");
            test(await(() -> dao.find("notice-7-2") != null, 2000), "a notice file becomes a DevNotice named by the file");
            DevNotice n = (DevNotice) dao.find("notice-7-2");
            test(n != null && "restart needed (new or removed static fields in Issue)".equals(n.getMessage()), "its first line is the message");
            test(n != null && "./build.sh -T+HotSwap hotRestart".equals(n.getCommand()), "its second line is the command");
            test(n != null && n.getKind() == DevNoticeKind.RESTART, "with no third line it asks for a restart");
            test(dao.find("notice-7-0") == null, "a banner replaces the one before: the DAO holds the current one");
            test(await(() -> ! Files.exists(d.resolve("notice-7-2")), 2000), "the file is deleted once read");
            test(dao.find("notice-7-1.tmp") == null && Files.exists(dir.resolve("notice-7-1.tmp")), "a .tmp file (being written) is never read");

            Files.writeString(dir.resolve("notice-7-3"), "swapped 2 classes in 3.1 s\\n\\ninfo\\n");
            test(await(() -> dao.find("notice-7-3") != null, 2000), "an info notice is put");
            test(((DevNotice) dao.find("notice-7-3")).getKind() == DevNoticeKind.INFO, "its third line is the kind");
            test(dao.find("notice-7-2") != null, "an info leaves a restart banner in place: the restart is still needed");
            Files.writeString(dir.resolve("notice-7-4"), "swapped 1 classes in 2.0 s\\n\\ninfo\\n");
            test(await(() -> dao.find("notice-7-4") != null, 2000) && dao.find("notice-7-3") == null, "an info replaces the info before it");

            Files.writeString(dir.resolve("notice-7-5"), "StringUtil.java:26: error: ';' expected\\n\\nerror\\n");
            test(await(() -> dao.find("notice-7-5") != null, 2000), "an error notice is put");
            test(((DevNotice) dao.find("notice-7-5")).getKind() == DevNoticeKind.ERROR && dao.find("notice-7-2") == null && dao.find("notice-7-4") == null, "an error is a banner: it replaces the others");
            Files.writeString(dir.resolve("notice-7-6"), "nothing to swap: no class changed (3.0 s)\\n\\ninfo\\n");
            test(await(() -> dao.find("notice-7-6") != null, 2000) && dao.find("notice-7-5") == null, "an info (the good build after it) replaces the error: it is fixed");

            Files.writeString(dir.resolve("clear-7-7"), "");
            test(await(() -> dao.find("notice-7-6") == null, 2000), "an empty clear- file (after a restart) empties the DAO");
            test(dao.find("clear-7-7") == null, "a clear is not a notice itself");

            Files.writeString(dir.resolve("notice-7-8"), "from a newer loop\\n\\nsomething-new\\n");
            test(await(() -> dao.find("notice-7-8") != null, 2000), "a kind this server does not know is still put, not dropped");
            test(((DevNotice) dao.find("notice-7-8")).getKind() == DevNoticeKind.RESTART, "and shown as a restart");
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
