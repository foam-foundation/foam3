/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.fs',
  name: 'DevNoticeWatcher',
  extends: 'foam.core.fs.PollingWatcher',

  documentation: `Turns each file the watch loop (tools/HotSwapLoop.js) writes into the folder named by the
    foam.devnotice.dir system property into a DevNotice in devNoticeDAO, then deletes the file. A file holds the
    message on line 1, the command on line 2 and the kind on line 3 (restart when absent); an empty file named
    clear-* clears. devNoticeDAO keeps the current state, so a page that connects late reads it: a banner
    replaces the one before, a clear removes it, and an INFO (a good build) replaces the INFO or the build error
    before it while a restart banner stays, since the server still runs the old shape. The loop writes
    <name>.tmp and renames it, so a .tmp file is never read. Registered by the 'live' deployment journal; without
    the property (any run but --watch) it logs once and does nothing.`,

  javaImports: [
    'foam.core.logger.Loggers',
    'foam.dao.DAO',
    'foam.mlang.MLang',
    'java.nio.file.Files',
    'java.nio.file.Path',
    'java.nio.file.Paths',
    'java.util.List'
  ],

  properties: [
    {
      // The loop empties the folder before it starts a server, so a file there at start is fresh: often the clear
      // it writes right after a restart, before this watcher's first look.
      name: 'reportExisting',
      value: true
    },
    {
      name: 'watchDir',
      javaFactory: 'return System.getProperty("foam.devnotice.dir", "");'
    }
  ],

  methods: [
    {
      name: 'acceptRequest',
      javaCode: 'return ! request.endsWith(".tmp");'
    },
    {
      name: 'handleRequest',
      javaCode: `
      Path file = Paths.get(getWatchDir(), request);
      try {
        DAO dao = ((DAO) x.get("devNoticeDAO")).inX(x);
        if ( request.startsWith("clear-") ) {
          dao.removeAll();
        } else {
          List<String> lines = Files.readAllLines(file);
          // A loop of another version may write a kind this server does not know: show it as a restart, never drop it.
          DevNoticeKind kind = DevNoticeKind.RESTART;
          try { if ( lines.size() > 2 ) kind = DevNoticeKind.valueOf(lines.get(2).trim().toUpperCase()); }
          catch ( IllegalArgumentException e ) { /* kept as RESTART */ }
          // An INFO is a good build: an error before it is fixed, a restart it follows is still needed.
          if ( kind == DevNoticeKind.INFO ) dao.where(MLang.NEQ(DevNotice.KIND, DevNoticeKind.RESTART)).removeAll();
          else dao.removeAll();
          dao.put(new DevNotice.Builder(x)
            .setId(request)
            .setMessage(lines.size() > 0 ? lines.get(0) : "")
            .setCommand(lines.size() > 1 ? lines.get(1) : "")
            .setKind(kind)
            .build());
        }
        Files.deleteIfExists(file);
      } catch ( java.io.IOException e ) {
        Loggers.logger(x, this).warning("DevNoticeWatcher could not read", file, e);
      }
      `
    }
  ]
});
