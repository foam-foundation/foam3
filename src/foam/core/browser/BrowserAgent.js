/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.browser',
  name: 'BrowserAgent',

  implements: [
    'foam.lang.ContextAgent'
  ],

  documentation: `Agent which launches a headless or headed browser.
Example usage: see foam.core.test.TestRunnerScript.js

The caller creates a new BrowserAgent
and overrides the waitTerminate method, which BrowserAgent
will call once the Browser is launched. Returning from
the waitTerminate method will close the browser process.

Optionally implement 'getTeeOutputStreamWriter' to receive data
from the Process inputStream, and 'getTeeErrorStreamWriter' to
receive data from the Process error inputStream.

Optionally implement destroyed to handled any post shutdown logic.

In this example, the caller waits for the browser to perform
an operation which will eventually set a completed flag.

      String path = "admin.tests"; // menu with TestBorder
      List<String> params = new ArrayList();
      params.add("testRunId="+testRun.getId());
      if ( !SafetyUtil.isEmpty(testRun.getFilter()) )
        params.add("filter=" + testRun.getFilter());

      BrowserAgent agent = new BrowserAgent(x, path, params) {
        public void waitTerminate(X x) {
          logger.info("BrowserAgent,waitTerminate");
          while ( true ) {
            try {
              TestRun tr = (TestRun) dao.find(id);
              if ( tr.getCompleted() )
                break;
              Thread.currentThread().sleep(5000);
            } catch (InterruptedException e) {
              break;
            }
          }
          logger.info("BrowserAgent,waitTerminate,exit");
        }
      };
      agent.setHeadless( ! Boolean.getBoolean(SYSTEM_TEST_HEADED) );
      agent.execute(x);
`,

  javaImports: [
    'foam.core.app.AppConfig',
    'foam.core.logger.Logger',
    'foam.core.logger.Loggers',
    'foam.core.logger.PrefixLogger',
    'foam.core.session.Session',
    'foam.dao.DAO',
    'foam.lang.Agency',
    'foam.lang.X',
    'foam.util.SafetyUtil',
    'static foam.mlang.MLang.AND',
    'static foam.mlang.MLang.EQ',
    'java.io.BufferedReader',
    'java.io.IOException',
    'java.io.InputStream',
    'java.io.InputStreamReader',
    'java.io.OutputStreamWriter',
    'java.net.URI',
    'java.net.URLEncoder',
    'java.nio.file.Files',
    'java.nio.file.Path',
    'java.util.concurrent.CompletableFuture',
    'java.util.concurrent.TimeUnit',
    'java.util.ArrayList',
    'java.util.Arrays',
    'java.util.List',
    'org.apache.commons.io.file.PathUtils'
  ],

  properties: [
    {
      documentation: 'Browser type to locate BrowserConfig',
      name: 'type',
      class: 'String',
      value: 'chrome'
    },
    {
      name: 'userId',
      class: 'Reference',
      of: 'foam.core.auth.User',
      value: 42 // foam admin
    },
    {
      name: 'path',
      class: 'String'
    },
    {
      name: 'params',
      class: 'List'
    },
    {
      documentation: 'timeout in seconds',
      name: 'timeout',
      class: 'Long',
      unit: 's',
      value: 30
    },
    {
      name: 'headless',
      class: 'Boolean',
      value: true
    },
    {
      name: 'process',
      class: 'Object'
    },
    {
      name: 'logger',
      class: 'FObjectProperty',
      of: 'foam.core.logger.Logger'
    },
    {
      documentation: `The profile folder made for this one launch, when the browser is
headless and the BrowserConfig has no dataDir. Without it, Chrome makes a profile
folder of its own and leaves that folder behind when Chrome is killed: one folder
of tens of MB for each launch. A headed browser keeps its own profile, because a
person is watching it. Empty when the BrowserConfig names a dataDir: that folder
belongs to the user.`,
      name: 'tempProfileDir',
      class: 'String',
      transient: true
    }
  ],

  javaCode: `
  public BrowserAgent(X x, String path, List params) {
    setX(x);
    setPath(path);
    setParams(params);
  }
  public BrowserAgent(X x, String path, List params, long userId) {
    setX(x);
    setPath(path);
    setParams(params);
    setUserId(userId);
  }
  `,

  methods: [
    {
      name: 'execute',
      javaCode: `
      final Logger logger = new PrefixLogger(new Object[] { "BrowserAgent", getPath() }, Loggers.logger(x));

      try {
        List<String> command = buildCommand(x);
        logger.info("Launching", command.toString());
        ProcessBuilder pb = new ProcessBuilder(command);
        final Process process = pb.start();
        setProcess(process);
        final OutputStreamWriter teeOutputWriter = getTeeOutputStreamWriter(x);
        final OutputStreamWriter teeErrorWriter = getTeeOutputErrorStreamWriter(x);

        try {
          CompletableFuture.runAsync(() -> {
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getInputStream()))) {
              String line = null;
              while ( (line = reader.readLine()) != null ) {
                logger.info(line);
                if ( teeOutputWriter != null ) {
                  teeOutputWriter.write(line);
                }
              }
            } catch (IOException e) {
              logger.warning("Process inputstream reader interupted");
            }
          });
          CompletableFuture.runAsync(() -> {
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(process.getErrorStream()))) {
              String line = null;
              while ( (line = reader.readLine()) != null ) {
                logger.error(line);
                if ( teeErrorWriter != null ) {
                  teeErrorWriter.write(line);
                }
              }
            } catch (IOException e) {
              logger.warning("Process errorstream reader interupted");
            }
          });
        } catch ( Throwable t ) {
          logger.error(t);
        }
      } catch (Throwable t) {
        logger.error(t);
      } finally {
        Process process = (Process) getProcess();
        if ( process == null ) {
          logger.warning("No process to destroy (browser launch failed).");
          deleteTempProfileDir(logger);
          destroyed(x);
          setProcess(null);
          return;
        }
        ProcessHandle processHandle = process.toHandle();
        ProcessHandle.Info processInfo = processHandle.info();
        logger.info("pid", processHandle.pid());

        boolean alive = process != null && process.isAlive();
        if ( alive ) {
          waitTerminate(x);
        }
        process.destroy();
        if ( alive ) {
          process.destroyForcibly();
        }
        // The browser writes to its profile until it ends, so the folder is deleted only after that.
        try {
          if ( ! process.waitFor(5, TimeUnit.SECONDS) ) {
            logger.warning("Browser still running 5s after destroy; its profile folder may not be deleted");
          }
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
        }
        deleteTempProfileDir(logger);
        destroyed(x);
        setProcess(null);
      }
      `
    },
    {
      documentation: `Removes the profile folder made for this launch, with everything in it.
A failure is logged: it must not hide the result of the run.`,
      name: 'deleteTempProfileDir',
      args: 'Logger logger',
      javaCode: `
      if ( SafetyUtil.isEmpty(getTempProfileDir()) ) return;
      Path dir = Path.of(getTempProfileDir());
      clearTempProfileDir();
      try {
        PathUtils.deleteDirectory(dir);
      } catch (Throwable t) {
        logger.warning("Could not delete temporary browser profile", dir, t);
      }
      `
    },
    {
      documentation: `Hook for caller to tee into the Process InputStream`,
      name: 'getTeeOutputStreamWriter',
      args: 'X x',
      type: 'java.io.OutputStreamWriter',
      javaCode: `
      return null;
      `
    },
    {
      documentation: `Hook for caller to tee into the Process Error InputStream`,
      name: 'getTeeOutputErrorStreamWriter',
      args: 'X x',
      type: 'java.io.OutputStreamWriter',
      javaCode: `
      return null;
      `
    },
    {
      documentation: `Hook for caller to control termination. Implement
waitTerminate and return when browser process can be closed.

new BrowserAgent(...) {
  public void waitTerminate(X x) {
    ...
  }
}
`,
      name: 'waitTerminate',
      args: 'X x',
      javaCode: `
      try {
        ((Process) getProcess()).waitFor(getTimeout(), TimeUnit.SECONDS);
      } catch (InterruptedException e) {
        // nop
      }
      `
    },
    {
      name: 'destroyed',
      args: 'X x',
      javaCode: `
        // nop
      `
    },
    {
      name: 'buildUrl',
      args: 'X x, BrowserConfig bc',
      type: 'String',
      javaCode: `
      String baseUrl = bc.getUrl();
      if ( SafetyUtil.isEmpty(baseUrl) ) baseUrl = ((AppConfig) x.get("appConfig")).getUrl();
      String sessionId = createSession(x);
      try {
        StringBuilder sb = new StringBuilder();
        sb.append(baseUrl);
        sb.append("/?sessionId=");
        sb.append(sessionId);
        sb.append("#");
        sb.append(getPath());
        if ( getParams() != null ) {
          List<String> params = getParams();
          for ( int i = 0; i < params.size(); i++ ) {
            if ( i == 0 )
              sb.append("?");
            else
              sb.append("&");
            String param = (String) params.get(i);
            int eq = param.indexOf('=');
            if ( eq >= 0 ) {
              sb.append(URLEncoder.encode(param.substring(0, eq), "UTF-8"));
              sb.append("=");
              sb.append(URLEncoder.encode(param.substring(eq + 1), "UTF-8"));
            } else {
              sb.append(URLEncoder.encode(param, "UTF-8"));
            }
          }
        }
        return URI.create(sb.toString()).toString();
      } catch (Exception e) {
        throw new RuntimeException("Failed url creation", e);
      }
      `
    },
    {
      documentation: `Builds the browser command line. For a headless launch with no dataDir,
it also makes the temporary profile folder (tempProfileDir); the execute method deletes
that folder when the browser ends.`,
      name: 'buildCommand',
      args: 'X x',
      type: 'List',
      javaCode: `
      clearTempProfileDir();
      BrowserConfig bc = (BrowserConfig) ((DAO) x.get("browserConfigDAO")).find(AND(EQ(BrowserConfig.ENABLED, true), EQ(BrowserConfig.TYPE, getType())));
      List list = new ArrayList();
      list.add(bc.getExecutable(x));
      // The user data directory goes FIRST, before the other flags: the configured dataDir,
      // or a temporary folder for a headless launch
      if ( ! SafetyUtil.isEmpty(bc.getDataDir()) ) {
        list.add("--user-data-dir=" + bc.getDataDir());
      } else if ( getHeadless() ) {
        try {
          setTempProfileDir(Files.createTempDirectory("foam-browser-").toString());
        } catch (IOException e) {
          throw new RuntimeException("Failed to create temporary browser profile", e);
        }
        list.add("--user-data-dir=" + getTempProfileDir());
      }
      if ( getHeadless() ) {
        list.addAll(List.of(bc.getHeadlessFlags()));
      } else {
        list.addAll(List.of(bc.getHeadedFlags()));
      }
      list.add(buildUrl(x, bc));
      return list;
      `
    },
    {
      name: 'createSession',
      args: 'X x',
      type: 'String',
      javaCode: `
      Session session = new Session();
      session.setUserId(getUserId());
      session.setRemoteHost("[0:0:0:0:0:0:0:1]");
      session = (Session) ((DAO) x.get("sessionDAO")).put_(x, session);
      return session.getId();
      `
    }
  ]
});
