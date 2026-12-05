---
name: foam-test-builder
description: Use when creating, registering, running, or fixing a FOAM test - a `*Test.js` run through `server-tests`, `client-tests` or `run-tests` - when choosing server (Java) versus client (JS) and a base class, wiring the pom flag or the `tests.jrl` row, or when a test will not run ("Test not run", "ERROR CREATING", "this.test is not a function", zero assertions, "Client tests timed out"). Invoke before writing or registering, since the language, flag and registration rules are not visible from the test class.
---

# FOAM test builder

A test is a `foam.core.test.Test` (server, `javaCode`) or `foam.core.test.JSTest` (client, JS `code`) whose `runTest` holds assertions. Whether it runs is decided by three things that must agree: the language, the pom flag, and a row in a loaded `tests.jrl`. A test the runner cannot find in `testDAO` reports `Test not run`, not a failure.

## Pick the side

| Behaviour under test | Side | Base class | `runTest` |
|---|---|---|---|
| server logic: DAO decorators, rules, `javaCode` methods, services, journal replay | server | `foam.core.test.Test` | `javaCode` |
| client logic: views, reactivity, `generateJava: false` code, JS-only mlang or parsers | client | `foam.core.test.JSTest` | `code: function(x)` |

Code marked `generateJava: false` has no Java and cannot run server-side; `javaCode` has no JS and cannot run in the browser. A change that spans both sides is two tests, one per side.

## Write it

The file goes in `<pkg>/test/`, package `<pkg>.test`, never beside the class it tests. `ls <pkg>/test/` first: when the directory exists it already has the `pom.js` and `tests.jrl` the test registers in. A `tests.jrl` at the package root is legacy, not a place to add to.

```javascript
foam.CLASS({
  package: 'foam.dao.test',
  name: 'MyServerTest',
  extends: 'foam.core.test.Test',          // language defaults to BEANSHELL: runs server-side
  javaImports: [ 'foam.core.auth.User', 'foam.dao.DAO', 'foam.dao.MDAO', 'foam.lang.X', 'foam.mlang.sink.Count' ],
  methods: [
    {
      name: 'runTest',
      javaCode: `
        DAO dao = new MDAO(User.getOwnClassInfo());
        X   tx  = x.put("userDAO", dao);   // supply what the code under test reads from x
        test(dao.find(1L) == null, "no row yet");
        expect(((Count) dao.select(new Count())).getValue(), 0L, "count of an empty DAO");
      `
    }
  ]
});
```

```javascript
foam.CLASS({
  package: 'foam.dao',
  name: 'MyClientTest',
  extends: 'foam.core.test.JSTest',        // language JS: the server keeps a stub and skips it
  requires: [ 'foam.dao.ArraySink' ],
  methods: [
    {
      name: 'runTest',
      code: function(x) {
        var sink = this.ArraySink.create();
        x.test(sink.array.length === 0, 'starts empty');   // x.test, never this.test
      }
    }
  ]
});
```

`test(boolean, message)` and `expect(value, expected, message)` are methods on the test instance in Java, and on the sub-context `x` in JS (`Test.js`), so JS writes `x.test(...)`. `async function` with `await` is fine in JS. Objects from `find` and `select` are frozen: `fclone()` before a setter.

Two things a client test meets that a server test does not:

- **A `JSTest` runs in the signed-in app** (`src/foam/core/test/TestBorder.js`), so `x.<name>DAO` is the real client DAO talking to the server. That makes it the way to prove what a browser put or `cmd` actually sends, such as whether an id made by a factory goes over the wire (`src/foam/core/job/test/JobClientTest.js`).
- **`requires:` takes classes only.** A `foam.LIB` such as `foam.core.job.Jobs` fails there with `Requires: Unknown class:` and the test stops before it runs; call the library by its full name instead (`foam.core.job.Jobs.poll(x, job)`).

### A class only the caller's context can resolve

Code that parses or decodes in some other context than the caller's fails only for classes the default context cannot find, such as a collection a user generated at runtime. A test with an ordinary class passes either way. Make the class unresolvable anywhere else: put an anonymous `SimpleFacetManager` whose `getClassInfo` answers for one made-up class name under `facetManager` in a sub-context, submit in that sub-context, and assert the rows arrive. Example: `src/foam/core/reflow/test/UploadAgentJobTest.js`, `testRowClassOnlyTheSubmitterKnows`.

Send the input the way the real caller does. An `UploadAgent` test that sets `data` directly skips the decode the browser path runs; build the batch with `foam.core.reflow.test.BrowserUploadBatch`, which gzips and base64-encodes the rows as `UploadAgent.compressData` does.

### A test that checks permissions as a user

Putting only a subject on the context does not make checks run as that user: `x.put("subject", new Subject(user))` keeps the test runner's session and group, so `auth.check(ux, "*")` stays true and every authorization assertion passes for the wrong reason. Pick one of two levers:

- **Stub the auth service** when the test calls the authorize methods directly. Override `check` on a `ProxyAuthService` and put it on the context (`src/foam/core/auth/test/PermissionedPropertyDAOTest.js`, `src/foam/core/reflow/test/FlowAuthorizationTest.js`).
- **Sign the user in with `foam.util.Auth.sudo(x, user)`** when the test goes through real groups and a served DAO. It applies a `Session` for the user (`src/foam/util/Auth.java:61-78`), so checks read the user's group. Save the user in `localUserDAO` first: the session looks it up and throws `UserNotFoundException` otherwise (`src/foam/core/session/Session.js:345-346`, thrown at `:486-489`).

Either way, open with the assertion that proves the context is not an admin:

```java
X ux = Auth.sudo(x, user);
test(! ((AuthService) x.get("auth")).check(ux, "*"), "the test user is not an admin");
```

## Register it

| Test | pom `files:` flag | `tests.jrl` row |
|---|---|---|
| server test | `js\|java` | `p({"class":"pkg.MyServerTest","id":"MyServerTest","description":"..."})` |
| client test extending `JSTest` | `js\|java` too | same; `JSTest` sets `language` to `JS` itself (`JSTest.js:22-26`) |
| client test extending plain `Test` with a JS `runTest` | `js\|java` too | same, plus `"language": 0` |
| standalone `.java` test | `javaFiles:` entry, `flags: "test"` | same as server |

The flags are plain `js|java` because the parent pulls in the test pom with `{ name: 'test/pom', flags: 'test' }`, and that flag already keeps every file in it out of a production build. Adding `&test` to each file repeats it. Only a test file listed in a pom without that gate, such as a legacy test beside its code, needs `js&test|java&test`.

The client row keeps the `java` half because the server instantiates every journalled test at boot, when it replays `tests.jrl` into `testDAO`; a JS-only class throws `ERROR CREATING: pkg.MyClientTest` there (`src/foam/lang/SimpleFacetManager.java:120`). The Java stub instantiates, and the server runner skips it because its `language` is `JS`.

A `tests.jrl` loads because the pom walk reaches its directory: the directory of a loaded `pom.js`, or any directory under it that has no pom of its own (`pmake.js`). Two things stop the walk without the `test` flag: any directory whose name ends in `test` or `tests` is skipped, `latest/` included (`pmake.js:94-95`), and any `tests.jrl` is skipped (`JournalMaker.js:186-187`), which is why a test pom sits under `projects:` with `flags: 'test'`. `journalFiles:` is an exclude list, not a registration. A journal never goes in `files:`, which expects JS modules and fails the build with `Cannot find module .../tests.js`. No comments inside a `.jrl`.

## Run it

```bash
./build.sh -W9090 server-tests:MyServerTest              # server side; -W dodges a dev server on 8080
./build.sh -W9090 client-tests:MyClientTest,OtherJsTest  # client side, comma-separated ids; add test-headed to watch the browser
./build.sh -W9090 run-tests:MyServerTest,MyClientTest    # both sides in one build
./build.sh --log-level:WARN server-tests:MyServerTest    # also print warnings; WARN, INFO or DEBUG
```

`server-tests:` regenerates and compiles production code and tests in one pass, so no `-o` first. The build is incremental; `-c` and `-XcleanAll` only cost time, `javaCode` edits included. A clean is needed in three cases only:

- a `pom.xml`, `javaDependencies` or `/build/lib` change, which `-XcleanAll` wipes and refetches;
- a model renamed or deleted, whose old `.class` stays behind because the Java generator writes files and never deletes them;
- a `.java` older than its `.class`, which a `git checkout` or restore can cause.

`-XcleanAll` in the same call as a test run loses the test classes: run `./build.sh -XcleanAll -o` first and the tests as a second call.

A server-side run prints ERROR lines only (`TestRunnerScript.setupServerSide`), so a `logger.warning` in the code under test never shows. When a test is about a warning, add `--log-level:WARN` before reading "it didn't log" as a result.

A client test runs in a browser against the built webroot, so it cannot read a file from the repository: a `fetch` of a repo path returns 404. Copy the file into the webroot with a `copy:` block in the test's `pom.js` and fetch the copied path. `target` sets the path under the build directory; without it the file lands in `journals/`, where the browser cannot reach it (`tools/CopyMaker.js`):

```js
copy: [ { source: '../data/matrix.jrl', target: 'webroot/my-test/matrix.jrl' } ]   // fetch('/my-test/matrix.jrl')
```

### Run a group of tests in one build

When several tests must always run together (one per customer, one per rule set), tag them instead of listing ids. Each `tests.jrl` row takes a suite name in `testSuite` (`src/foam/core/test/Test.js:74`):

```
p({"class":"com.acme.rules.test.WidgetRulesTest","id":"WidgetRulesTest","testSuite":"RulesRegression","description":"..."})
```

```bash
./build.sh -W9090 server-tests --test-suites:RulesRegression          # every server test tagged RulesRegression
./build.sh -W9090 run-tests --test-suites:RulesRegression,Smoke       # both sides, two suites
```

`--test-suites:` (`tools/JavaTooling.js:61`) sets `-Dfoam.test.suites`, and the runner keeps only tests whose `testSuite` is in that comma-separated list, on the server side and the client side (`src/foam/core/test/TestRunnerScript.js:357-361`, `:437-441`). Test ids given as well (`server-tests:A,B`) filter further: a test must match both. No test calls the others and nothing new is written: a test joins the group by adding the tag to its row, so one command keeps covering every member as the group grows. `testSuite` holds one name, so a test belongs to one suite.

## Read the result

Trust the tally and the `✘ FAILURE:` lines, never the exit code: the build exits non-zero on boot assertions and on other suites' failures.

```bash
grep -niE "PASSED:|FAILED:|✘ FAILURE|Test not run|ERROR CREATING" test.log
```

Boot prints `Assertion failed: Axiom name conflict ...`, `Could not find any registered class ...`, `Element N of actions is not an instance of Action ...` on every run; none of them is the test. Client results arrive after the `BrowserAgent ... Launching` line, from the browser; a terminal `Client tests made no progress for 30 seconds after N results. Tests may still be running in the browser.` means the browser stopped reporting, and the runner counts it as one failed test (`TestRunnerScript.js:511-518`): rerun with `--test-headed` to see where it stalled.

## When it will not run

| Symptom | Cause | Fix |
|---|---|---|
| `WARNING :: Test not run: MyTest. Mode: server. Possible client/server/suite mismatch or typo.` on a `JSTest` | expected: `language: 0` makes the server skip it | run it with `client-tests:` |
| the same on a server `Test` | not in `testDAO`: no row, a `tests.jrl` the walk never reached, or an id typo; the warning only fires for ids named on the command line | add the row where the walk reaches it, and check the id |
| nothing runs, no warning | `enabled: false` on the row; both runners select `EQ(Test.ENABLED, true)` first | drop the field or set it true |
| `ERROR CREATING: pkg.MyClientTest` at replay | flagged `js` only, no Java class to instantiate | `js\|java` |
| `Cannot find module .../tests.js` from pmake | the journal is in `files:` | remove it; a `.jrl` beside a loaded pom needs no entry |
| `this.test is not a function` | `this.test` in a JS `runTest` | `x.test(...)` |
| a JS test passes on the server with 0 assertions | its Java `runTest` is the NOOP stub | `language: 0` on the row, or `extends: JSTest` |
| `Object is frozen` | a setter on a `find`/`select` result | `fclone()`, then `put_()` the clone |

## Worked examples

- server, direct Java: `src/foam/dao/SequenceNumberDAOTest.js`
- server, inline BeanShell in a journal with no class of its own: the `FixedSizeDAOTest` row in `src/foam/dao/tests.jrl`
- client JS: `src/foam/parse/test/QueryParserJSTest.js`
- pure JS unit: `src/foam/parse/test/SimpleQueryParserTest.js`
