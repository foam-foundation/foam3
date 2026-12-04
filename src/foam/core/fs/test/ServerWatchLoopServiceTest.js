/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.fs.test',
  name: 'ServerWatchLoopServiceTest',
  extends: 'foam.core.fs.test.WatcherTestBase',

  javaImports: [
    'foam.core.auth.AuthorizationException',
    'foam.core.auth.ProxyAuthService',
    'foam.core.fs.ServerWatchLoopService',
    'foam.lang.X',
    'java.nio.file.Files',
    'java.nio.file.Path',
    'java.nio.file.attribute.FileTime',
    'java.util.List',
    'java.util.stream.Collectors',
    'java.util.stream.Stream'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        X allowX = x.put("auth", new ProxyAuthService() {
          @Override
          public boolean check(X x, String permission) { return "watchloop.restart".equals(permission); }
        });
        X denyX = x.put("auth", new ProxyAuthService() {
          @Override
          public boolean check(X x, String permission) { return false; }
        });
        ServerWatchLoopService service = new ServerWatchLoopService();
        String before = System.getProperty("foam.devnotice.dir");
        Path   swap   = null;
        try {
          swap = Files.createTempDirectory("swap");
          // The loop names its notices folder; the ask folder and loop.pid are its siblings.
          System.setProperty("foam.devnotice.dir", swap.resolve("notices").toString());

          test(refusal(service, denyX).equals("AuthorizationException"), "a user without watchloop.restart is refused");

          test(refusal(service, allowX).contains("has stopped"), "with no loop.pid the loop has stopped: refused, and says how to start it");
          Path pid = Files.writeString(swap.resolve("loop.pid"), "1");
          Files.setLastModifiedTime(pid, FileTime.fromMillis(System.currentTimeMillis() - 60000));
          test(refusal(service, allowX).contains("has stopped"), "a loop.pid not touched for a minute was left by a killed loop: refused");

          Files.setLastModifiedTime(pid, FileTime.fromMillis(System.currentTimeMillis()));
          Path ask = Files.createDirectories(swap.resolve("ask"));
          Files.writeString(ask.resolve("page-old.answer"), "{}");
          Files.writeString(ask.resolve("cli-1.answer"), "{}");
          test(refusal(service, allowX).isEmpty(), "with a live loop the ask goes through");
          List<String> files;
          try ( Stream<Path> s = Files.list(ask) ) {
            files = s.map(p -> p.getFileName().toString()).sorted().collect(Collectors.toList());
          }
          test(files.stream().filter(f -> f.startsWith("page-") && f.endsWith(".restart")).count() == 1, "it writes one page-<id>.restart request: " + files);
          test(files.stream().noneMatch(f -> f.endsWith(".tmp")), "renamed whole: no .tmp is left for the loop to skip");
          test(! files.contains("page-old.answer") && files.contains("cli-1.answer"), "it removes the answers to earlier page asks, which nobody reads, and leaves a command's");

          System.clearProperty("foam.devnotice.dir");
          test(refusal(service, allowX).contains("No watch loop runs this server"), "a server the loop did not start (no foam.devnotice.dir) refuses");
        } catch ( Exception e ) {
          throw new RuntimeException(e);
        } finally {
          if ( before == null ) System.clearProperty("foam.devnotice.dir"); else System.setProperty("foam.devnotice.dir", before);
          try { if ( swap != null ) deleteTree(swap); } catch ( java.io.IOException e ) { /* a temp folder */ }
        }
      `
    },
    {
      name: 'refusal',
      documentation: 'What restart() refused with: the exception class for an AuthorizationException, else its message; empty when it went through.',
      type: 'String',
      args: 'ServerWatchLoopService service, X x',
      javaCode: `
        try {
          service.restart(x);
          return "";
        } catch ( AuthorizationException e ) {
          return "AuthorizationException";
        } catch ( RuntimeException e ) {
          return String.valueOf(e.getMessage());
        }
      `
    }
  ]
});
