/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.fs',
  name: 'ServerWatchLoopService',
  implements: [ 'foam.core.fs.WatchLoopService' ],

  documentation: `Asks the watch loop the way ./build.sh -T+HotSwap hotRestart does: an empty request file
    <build>/swap/ask/<id>.restart, written as <id>.restart.tmp and renamed so the loop never reads half of it
    (tools/HotSwapLoop.js, REQUEST). The folder is the sibling of the notices folder the loop names in the
    foam.devnotice.dir system property, set only for a server the loop started.`,

  javaImports: [
    'foam.core.auth.AuthService',
    'foam.core.auth.AuthorizationException',
    'foam.util.SafetyUtil',
    'java.nio.file.DirectoryStream',
    'java.nio.file.Files',
    'java.nio.file.Path',
    'java.nio.file.Paths',
    'java.nio.file.StandardCopyOption',
    'java.util.UUID'
  ],

  constants: [
    {
      // The loop touches loop.pid every 2 s; older than this, it was left by a loop that was killed
      // (HotSwapLoop.js STALE_MS).
      name: 'STALE_MS',
      type: 'long',
      value: 15000
    }
  ],

  methods: [
    {
      name: 'restart',
      javaCode: `
      if ( ! ((AuthService) x.get("auth")).check(x, "watchloop.restart") ) throw new AuthorizationException();

      String notices = System.getProperty("foam.devnotice.dir", "");
      if ( SafetyUtil.isEmpty(notices) ) throw new RuntimeException("No watch loop runs this server: start it with ./build.sh -T+HotSwap --watch");

      Path swap = Paths.get(notices).getParent();
      Path pid  = swap.resolve("loop.pid");
      try {
        if ( ! Files.exists(pid) || System.currentTimeMillis() - Files.getLastModifiedTime(pid).toMillis() > STALE_MS )
          throw new RuntimeException("The watch loop has stopped: restart it with ./build.sh -T+HotSwap --watch");

        Path   ask = Files.createDirectories(swap.resolve("ask"));
        // The loop answers every ask; no page reads its answer, so the next ask removes the earlier ones.
        try ( DirectoryStream<Path> answers = Files.newDirectoryStream(ask, "page-*.answer") ) {
          for ( Path answer : answers ) Files.deleteIfExists(answer);
        }
        String id  = "page-" + UUID.randomUUID();
        Path   tmp = Files.write(ask.resolve(id + ".restart.tmp"), new byte[0]);
        Files.move(tmp, ask.resolve(id + ".restart"), StandardCopyOption.ATOMIC_MOVE);
      } catch ( java.io.IOException e ) {
        throw new RuntimeException("Could not ask the watch loop to restart", e);
      }
      `
    }
  ]
});
