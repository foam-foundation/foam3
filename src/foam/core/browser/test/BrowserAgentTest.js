/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.browser.test',
  name: 'BrowserAgentTest',
  extends: 'foam.core.test.Test',

  documentation: `A fake browser (a shell script) records three things: that it ran, the
--user-data-dir it was given, and whether that folder existed while it ran. The test
needs a POSIX sh, so it does not run on Windows.`,

  javaImports: [
    'foam.core.browser.BrowserAgent',
    'foam.core.browser.BrowserConfig',
    'foam.dao.DAO',
    'foam.dao.MDAO',
    'foam.lang.X',
    'java.io.IOException',
    'java.nio.file.Files',
    'java.nio.file.Path',
    'java.nio.file.attribute.PosixFilePermissions',
    'java.util.List',
    'org.apache.commons.io.file.PathUtils'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
      try {
        runBrowserTest(x);
      } catch (IOException e) {
        throw new RuntimeException(e);
      }
      `
    },
    {
      name: 'runBrowserTest',
      args: 'X x',
      javaThrows: ['java.io.IOException'],
      javaCode: `
      Path work   = Files.createTempDirectory("foam-browser-test-");
      Path record = work.resolve("record.txt");
      Path fake   = writeFakeBrowser(work, "fake-browser.sh", record, "");
      Path hung   = writeFakeBrowser(work, "hung-browser.sh", record, "exec sleep 30\\n");

      try {
        // no dataDir: a temporary profile folder lives for the run only
        String dir = launch(x, fake, record, null, true, 30);
        test(ran(record), "fake browser ran");
        test(dir != null && dir.contains("foam-browser-"), "browser was given a temporary profile folder");
        test(Files.readAllLines(record).contains("existed"), "profile folder existed while the browser ran");
        test(dir != null && ! Files.exists(Path.of(dir)), "temporary profile folder is deleted after the run");

        // a configured dataDir is the user's: kept
        Path mine = Files.createDirectory(work.resolve("mine"));
        dir = launch(x, fake, record, mine.toString(), true, 30);
        test(ran(record), "fake browser ran with a configured dataDir");
        test(mine.toString().equals(dir), "configured dataDir is passed to the browser");
        test(Files.exists(mine.resolve("profile-file")), "configured dataDir is kept after the run");

        // a browser that has to be killed at the timeout still leaves nothing behind
        dir = launch(x, hung, record, null, true, 1);
        test(ran(record), "hung fake browser ran");
        test(dir != null && ! Files.exists(Path.of(dir)), "temporary profile folder is deleted after a killed browser");

        // a headed browser keeps its own profile: no flag, no temporary folder
        dir = launch(x, fake, record, null, false, 30);
        test(ran(record), "fake browser ran headed");
        test(dir == null, "headed launch is given no --user-data-dir");
      } finally {
        PathUtils.deleteDirectory(work);
      }
      `
    },
    {
      documentation: 'A shell script that records that it ran and its --user-data-dir, makes a file in that folder, then runs the script lines in the tail argument (for example a sleep that hangs).',
      name: 'writeFakeBrowser',
      type: 'Path',
      args: 'Path work, String name, Path record, String tail',
      javaThrows: ['java.io.IOException'],
      javaCode: `
      Path script = work.resolve(name);
      Files.writeString(script,
        "#!/bin/sh\\n" +
        "echo ran >> '" + record + "'\\n" +
        "for a in \\"$@\\"; do\\n" +
        "  case \\"$a\\" in --user-data-dir=*)\\n" +
        "    d=\\"\${a#--user-data-dir=}\\"\\n" +
        "    echo \\"dir=$d\\" >> '" + record + "'\\n" +
        "    touch \\"$d/profile-file\\" && echo existed >> '" + record + "' ;;\\n" +
        "  esac\\n" +
        "done\\n" + tail);
      Files.setPosixFilePermissions(script, PosixFilePermissions.fromString("rwxr-xr-x"));
      return script;
      `
    },
    {
      name: 'launch',
      type: 'String',
      javaThrows: ['java.io.IOException'],
      args: 'X x, Path fake, Path record, String dataDir, boolean headless, long timeout',
      javaCode: `
      Files.deleteIfExists(record);
      BrowserConfig bc = new BrowserConfig();
      bc.setId("fake");
      bc.setType("fake");
      bc.setEnabled(true);
      bc.setExecPaths(new String[] { fake.toString() });
      bc.setHeadlessFlags(new String[] {});
      bc.setHeadedFlags(new String[] {});
      bc.setUrl("http://localhost");
      if ( dataDir != null ) bc.setDataDir(dataDir);
      DAO dao = new MDAO(BrowserConfig.getOwnClassInfo());
      dao.put(bc);

      BrowserAgent agent = new BrowserAgent(x.put("browserConfigDAO", dao), "test", List.of());
      agent.setType("fake");
      agent.setHeadless(headless);
      agent.setTimeout(timeout);
      agent.execute(x.put("browserConfigDAO", dao));
      for ( String line : Files.readAllLines(record) ) {
        if ( line.startsWith("dir=") ) return line.substring(4);
      }
      return null;
      `
    },
    {
      documentation: 'Did the fake browser start?',
      name: 'ran',
      type: 'boolean',
      args: 'Path record',
      javaThrows: ['java.io.IOException'],
      javaCode: `
      return Files.exists(record) && Files.readAllLines(record).contains("ran");
      `
    }
  ]
});
