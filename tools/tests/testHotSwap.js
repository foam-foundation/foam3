#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// Tests for Java hot swap (the helpers and wiring in tools/HotSwapTooling.js, its hooks in tools/JavaTooling.js, and HotSwap.java).
// Runs in node. The smoke test at the end needs a JetBrains Runtime: set HOTSWAP_JBR to its folder
// (or have ~/jbr); without one it says so and skips. HOTSWAP_SMOKE=off skips it on purpose.
//
// Usage: node foam3/tools/tests/testHotSwap.js

var fs_    = require('fs');
var os_    = require('os');
var path_  = require('path');
var vm_    = require('vm');
var child_ = require('child_process');

// HotSwapTooling.js is a foam.POM file, so load() runs it with the build's globals stubbed; its helpers are its module.exports.
var hs = load().hs;

var passes = 0, failures = 0;

function test(ok, message) {
  if ( ok ) { passes++; console.log('  ok   ' + message); }
  else      { failures++; console.log('  FAIL ' + message); }
}

// ---- the pure parts

function serverJvm() {
  console.log('server JVM');
  var off = hs.serverJvm({ hotSwap: false, javaHome: '', debugPort: 8005, platform: 'darwin' });
  test(off.java === 'java' && off.args.length === 0 && ! off.error, 'without --hot-swap: java on the path, no extra arguments');

  var on = hs.serverJvm({ hotSwap: true, javaHome: '/x/jbr', debugPort: 8005, platform: 'darwin' });
  test(on.java === '/x/jbr/bin/java', 'the chosen java home runs the server');
  test(on.args.indexOf('-XX:+AllowEnhancedClassRedefinition') !== -1, 'the swap flag is set');
  test(on.args.some(a => /^-agentlib:jdwp=.*address=127\.0\.0\.1:8005$/.test(a)), 'the debug agent listens on 127.0.0.1 and the given port');
  test(! on.args.some(a => /address=(\*|0\.0\.0\.0|:)/.test(a) || /address=\d+$/.test(a)), 'no argument binds a wider address');
  test(on.args.every(a => /^-(XX|agentlib)/.test(a)), 'nothing else is added');

  var susp = hs.serverJvm({ hotSwap: true, javaHome: '', debugPort: 8005, suspend: true, platform: 'darwin' });
  test(susp.args.some(a => /suspend=y,.*address=127\.0\.0\.1:8005$/.test(a)), '-s (suspend) is kept with --hot-swap');
  test(on.args.some(a => /suspend=n,/.test(a)), 'without -s the server does not wait');

  var win = hs.serverJvm({ hotSwap: true, javaHome: '', debugPort: 8005, platform: 'win32' });
  test(/not supported on Windows/.test(win.error), 'Windows is refused in words');
}

function jvmCheck() {
  console.log('JVM check');
  var fake = (status, output) => () => ({ status: status, output: output });
  var ok = hs.checkJvm({ java: 'j', release: '21', run: fake(0, '    java.class.version = 65.0\n') });
  test(ok.ok, 'a JVM that runs release 21 classes passes for release 21');
  var old = hs.checkJvm({ java: 'j', release: '24', run: fake(0, 'java.class.version = 65.0') });
  test(! old.ok && /up to version 65, but the build writes version 68 \(--java-release:24\).*--java-release:21/.test(old.message), 'an older JVM than the release fails and says what to change: ' + old.message);
  var noflag = hs.checkJvm({ java: 'j', release: '21', run: fake(1, 'Unrecognized VM option \'AllowEnhancedClassRedefinition\'\nError') });
  test(! noflag.ok && /needs a JetBrains Runtime/.test(noflag.message) && /Unrecognized VM option/.test(noflag.message), 'a JVM that refuses the flag fails with its own words');
  var sj = hs.serverJvm({ hotSwap: true, javaHome: '', debugPort: 1, platform: 'linux', release: '24', run: fake(0, 'java.class.version = 65.0') });
  test(sj.error && sj.args.length === 0, 'serverJvm with a release returns the check error');
}

function answers() {
  console.log('swap answers');
  var r = (status, out, extra) => Object.assign({ status: status, stdout: out, stderr: '' }, extra || {});
  test(hs.swapAnswer(r(0, 'swapped 1 classes')).code === 0, 'exit 0 is a swap');
  test(hs.swapAnswer(r(2, 'the JVM refused')).code === 2, 'exit 2 is a refusal');
  test(hs.swapAnswer(r(3, 'cannot attach')).code === 3, 'exit 3 is no attach');
  var helper = hs.swapAnswer(r(1, '', { stderr: 'HotSwap.java:3: error: boom' }));
  test(helper.code === 4 && /helper failed/.test(helper.message) && /boom/.test(helper.message), 'any other exit is a helper failure and shows its error');
  var late = hs.swapAnswer(r(null, '', { error: Object.assign(new Error('x'), { code: 'ETIMEDOUT' }) }));
  test(late.code === 5 && /more than 120 s/.test(late.message), 'a timeout is its own answer');
  var nojdi = hs.swapAnswer(r(1, '', { stderr: 'HotSwap.java:8: error: package com.sun.jdi does not exist' }));
  test(nojdi.code === 4 && /needs the JDK modules jdk\.compiler and jdk\.jdi.*jbrsdk/.test(nojdi.message), 'a JVM without jdk.jdi or jdk.compiler is named plainly');
  var seen;
  hs.swapClasses({ java: 'j', port: 8005, classesDir: 'c', manifest: 'm', startedAt: 1234, spawn: (f, args, o) => { seen = { f: f, args: args, o: o }; return r(0, 'ok'); } });
  test(seen.args.slice(1).join(' ') === '8005 c m 1234' && seen.args[0].endsWith('HotSwap.java'), 'the helper gets port, classes folder, manifest and the start time');
  process.env.JAVA_TOOL_OPTIONS = '-agentlib:jdwp=x';
  hs.swapClasses({ java: 'j', port: 1, classesDir: 'c', manifest: 'm', spawn: (f, args, o) => { seen = o; return r(0, ''); } });
  test(seen.env.JAVA_TOOL_OPTIONS === undefined, 'the helper does not inherit the server debug agent');
  delete process.env.JAVA_TOOL_OPTIONS;
}

// ---- the wiring: run the tooling files' own task functions, stacked like the build, with recorded commands

var BUILD = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'hotswap-build-'));
// A home with no ~/jbr, so a run never picks up the JetBrains Runtime of the machine running the tests.
var NO_HOME = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'hotswap-home-'));

// Loads JavaTooling.js, then (unless javaOnly) HotSwapTooling.js, into one context, as the build loads its
// tooling: shared globals, each file a module. Answers { poms, ctx, exits, hs } (hs: HotSwapTooling's exports).
function load(javaOnly) {
  var poms = [], exits = [], hs;
  var ctx = { TIMESTAMP: 't', foam: { POM: p => poms.push(p) }, process: Object.assign(Object.create(process), { exit: c => { exits.push(c); throw new Error('exit'); } }), console: console };
  vm_.createContext(ctx);
  ( javaOnly ? [ 'JavaTooling.js' ] : [ 'JavaTooling.js', 'HotSwapTooling.js' ] ).forEach(name => {
    var file = path_.join(__dirname, '..', name);
    var module = { exports: {} };
    // Like node's require: the file's own top-level names stay in its own function scope.
    var wrapped = vm_.runInContext('(function(module, require, __dirname) {' + fs_.readFileSync(file, 'utf8') + '\n})', ctx);
    wrapped(module, require('module').createRequire(file), path_.join(__dirname, '..'));
    hs = module.exports;
  });
  return { poms: poms, ctx: ctx, exits: exits, hs: hs };
}

// The tasks the harness runs in full when a task depends on or executes them. Of the build's other tasks only
// the hooks of the tooling files after JavaTooling run (HotSwapTooling's); JavaTooling's own work is recorded.
var RUNS = [ 'pomEnvs', 'javacParameters', 'serverJvmArgs', 'testSetup', 'genJava', 'hotSwap' ];

// Runs one task, or a line of tasks, with these globals, like the build: for each tooling file that has the task,
// in load order, its dependencies, then its body (build.js runs same-named tasks of every tooling file, in order),
// and each task once per line. Answers what it ran; order lists tasks and pmake calls as they happened.
function run(tasks, globals, javaOnly, stubs) {
  var l = load(javaOnly);
  var swapGlobals = javaOnly ? {} : { HOT_SWAP: false, SWAP: false, WATCH: false };
  Object.assign(l.ctx, { JAVA_OPTS: '', HOST_NAME: 'localhost', APP_NAME: 'a', WEBROOT: 'w', TIMEZONE: 'GMT', DEBUG: false, SUSPEND: false,
    DEBUG_PORT: 8005, BUILD_ONLY: false, BUILD_DIR: BUILD, JAVA_MAIN_CLASS: 'my.Main', JAVA_MAIN_ARGS: 'x', JAVA: '/usr/bin/java',
    SERVER_JAVA_HOME: '', JAVA_RELEASE: '21', CORE_PIDFILE: '/dev/null', FLAGS: 'js,java', TAR: false, JAR: false, RESTART: false,
    CLEAN: false, CLEAN_ALL: false, BACKUP_RUNTIME_JOURNALS: false, DELETE_RUNTIME_JOURNALS: false, APP_ROOT: '/opt',
    SERVER_JVM_ARGS: [], CORE_LAUNCHER: '', JAVA_MAKERS: 'Java,Maven,Javac', WEB_PORT: '8080', JAVA_MAKER_ARGS: '', HOME_DIR: NO_HOME, JAVAC_PARAMETERS: '', JAR_INCLUDES: '', VERBOSE: false, POMS: '', FAST_JAVA: 'off', TESTS: '', BENCHMARKS: '' }, swapGlobals, globals);
  var ran = { commands: [], errors: [], spawned: [], exits: l.exits, logs: [], executed: [], order: [] };
  l.ctx.console = Object.assign(Object.create(console), { log: (...m) => ran.logs.push(m.join(' ').split('\n')[0]) });
  var line = [].concat(tasks);
  var fired = {};
  var exec = name => {
    ran.executed.push(name);
    ran.order.push(name);
    if ( fired[name] ) return;
    fired[name] = true;
    var full = RUNS.includes(name) || line.includes(name);
    l.poms.forEach((p, i) => {
      if ( ! full && i === 0 ) return;
      var t = p.tasks[name];
      if ( ! t ) return;
      t[2].forEach(d => typeof d === 'function' ? d.call(self) : exec(d));
      t[3].call(self);
    });
  };
  var self = {
    execSync: c => { ran.commands.push(c); return ''; },
    spawn: (f, a, o) => { ran.spawned.push({ file: f, args: a, env: o.env }); return { pid: 1 }; },
    writeFileSync: () => {}, showSummary: () => {}, info: () => {}, addJournal: () => {}, pmake: { bind: (t, args) => () => ran.order.push('pmake ' + args) },
    comma: (a, b) => a ? a + ',' + b : b, execute: exec, flag: () => l.ctx.FLAGS,
    error: m => { ran.errors.push(m); throw new Error('stop'); }
  };
  Object.assign(self, stubs);
  // A crash means the run went on into work the harness does not stub: a test sees it as an error, not as a refusal.
  try { line.forEach(exec); } catch (e) { if ( e.message !== 'stop' && e.message !== 'exit' ) ran.errors.push('crashed: ' + e.message); }
  ran.opts = l.ctx.JAVA_OPTS;
  ran.makerArgs = l.ctx.JAVA_MAKER_ARGS;
  ran.serverJavaHome = l.ctx.SERVER_JAVA_HOME;
  return ran;
}

var JBR21 = { HOT_SWAP: true, SERVER_JAVA_HOME: jbrHome() || '/nowhere' };

function wiring() {
  console.log('wiring: JavaTooling.js alone, and with HotSwapTooling.js (-T+HotSwap)');
  // Without -T+HotSwap the globals HOT_SWAP and SWAP do not exist: JavaTooling must never name them.
  var alone = run('startCORE', {}, true);
  test(alone.errors.length === 0 && alone.commands.length === 1 && ! /jdwp|AllowEnhanced/.test(alone.commands[0]), 'JavaTooling alone starts CORE with no hot swap globals defined');
  var aloneAll = run('all', { BUILD_ONLY: true }, true);
  test(aloneAll.errors.length === 0 && aloneAll.executed.indexOf('genJava') !== -1, 'JavaTooling alone builds (all) with no hot swap globals defined');
  var aloneDbg = run('startCORE', { DEBUG: true }, true);
  test(/jdwp=.*address=127\.0\.0\.1:8005/.test(aloneDbg.opts), 'JavaTooling alone: start-core --debug works as before (agent in JAVA_OPTS)');
  var src = fs_.readFileSync(path_.join(__dirname, '..', 'JavaTooling.js'), 'utf8');
  test(! /HOT_SWAP|\bSWAP\b|AllowEnhancedClassRedefinition|swap-manifest/.test(src), 'JavaTooling.js names no hot swap setting');

  var plain = run('startCORE', {});
  test(plain.commands.length === 1 && /^"java"  -cp/.test(plain.commands[0]) && ! /jdwp|AllowEnhanced/.test(plain.commands[0] + plain.opts), 'start-core without --hot-swap: no swap flag, no debug agent');
  var dbg = run('startCORE', { DEBUG: true });
  test(/jdwp=.*address=127\.0\.0\.1:8005/.test(dbg.opts), 'start-core --debug works as before (agent in JAVA_OPTS)');
  test(run('javacParameters', { SWAP: true, HOT_SWAP: true }).makerArgs === ' -swapManifest=' + BUILD + '/swap-manifest', '--swap asks JavacMaker for the swap manifest');
  test(run('javacParameters', {}).makerArgs === '', 'without --swap, JavacMaker gets no swap manifest');

  if ( ! jbrHome() ) { console.log('  skip the --hot-swap command lines: no JetBrains Runtime'); }
  else {
    var hot = run('startCORE', JBR21);
    var cmd = hot.commands[0] || '';
    test(cmd.indexOf('"' + JBR21.SERVER_JAVA_HOME + '/bin/java"') === 0, 'start-core --hot-swap runs the chosen java: ' + cmd.slice(0, 60));
    test(/ -XX:\+AllowEnhancedClassRedefinition /.test(cmd) && /-agentlib:jdwp=.*address=127\.0\.0\.1:8005 /.test(cmd), 'the flag and the loopback agent are on the server command line');
    test(! /jdwp|AllowEnhanced/.test(hot.opts), 'neither goes into JAVA_TOOL_OPTIONS, so child JVMs do not get them');
    var hotDbg = run('startCORE', Object.assign({ DEBUG: true }, JBR21));
    test(( hotDbg.commands[0] || '' ).split('-agentlib:jdwp').length === 2 && ! /jdwp/.test(hotDbg.opts), 'with -D and --hot-swap there is one debug agent, on the command line');

    var asyncRun = run('startCOREAsync', JBR21);
    var sp = asyncRun.spawned[0];
    test(sp && sp.file === "'" + JBR21.SERVER_JAVA_HOME + "/bin/java'" && sp.args.indexOf('-XX:+AllowEnhancedClassRedefinition') !== -1 && sp.args.indexOf('my.Main') > sp.args.indexOf('-cp'), 'start-core-async --hot-swap: same java and arguments');
    test(sp && ! /jdwp|AllowEnhanced/.test(sp.env.JAVA_TOOL_OPTIONS), 'start-core-async: the env has neither');

    // One release past what this JetBrains Runtime runs.
    var have = jbrClassVersion(JBR21.SERVER_JAVA_HOME);
    var tooOld = run('startCORE', Object.assign({}, JBR21, { JAVA_RELEASE: String(have - 44 + 1) }));
    test(tooOld.errors.length === 1 && new RegExp('version ' + have).test(tooOld.errors[0]) && tooOld.commands.length === 0, 'a release the JVM cannot run stops the start with a message');

    test(fs_.existsSync(path_.join(BUILD, 'swap-live')), 'a hot swap start writes the swap-live baseline');
    fs_.writeFileSync(path_.join(BUILD, 'swap-stale'), '');
    fs_.writeFileSync(path_.join(BUILD, 'swap-manifest'), 'A.class\n');
    run('startCORE', JBR21);
    test(! fs_.existsSync(path_.join(BUILD, 'swap-stale')) && ! fs_.existsSync(path_.join(BUILD, 'swap-manifest')), 'a start clears the stale mark and the pending list');
    var susp = run('startCORE', Object.assign({ SUSPEND: true }, JBR21));
    test(/suspend=y/.test(susp.commands[0]), 'start-core --hot-swap -s: the server waits for the debugger');
    var quoted = run('startCOREAsync', Object.assign({}, JBR21, { SERVER_JAVA_HOME: JBR21.SERVER_JAVA_HOME + '/../x y' }));
    test(quoted.spawned.length === 0 || /^'.* .*'$/.test(quoted.spawned[0].file), 'a java home with a space is quoted for bash');
  }

  // --hot-swap with runs it does not apply to: refused in words, before any build work
  var work = [ 'genJava', 'buildJar', 'buildResourcesJar', 'startCORE', 'startCORETest', 'stopCORE' ];
  [ [ 'all', { JAR: true } ], [ 'all', { TAR: true } ], [ 'buildJar', {} ], [ 'buildResourcesJar', {} ], [ 'runTests', {} ], [ 'javaBenchmarks', {} ] ].forEach(([ t, g ]) => {
    var rr = run(t, Object.assign({ HOT_SWAP: true }, g));
    var did = rr.executed.slice(1).filter(n => work.includes(n));
    test(rr.errors.length === 1 && /does not apply to/.test(rr.errors[0]) && ! did.length, t + ( g.TAR ? ' --tar' : g.JAR ? ' --jar' : '' ) + ' with --hot-swap is refused before any work: ' + ( rr.errors[0] || '(not refused)' ).slice(0, 60) + ( did.length ? ' (ran ' + did + ')' : '' ));
  });

  // A line of tasks runs each once: a pomEnvs that ran before a later task set JAR, or before a test run, does not let it through.
  var late = run([ 'pomEnvs', 'buildJar' ], { HOT_SWAP: true, SWAP: true });
  test(late.errors.length === 1 && /jar and tar/.test(late.errors[0]) && ! late.order.some(o => /^pmake /.test(o)) && late.executed.indexOf('hotSwap') === -1, 'pomEnvs then buildJar: refused before javac, nothing swapped: ' + ( late.errors[0] || '(not refused)' ).slice(0, 50));
  var lateTests = run([ 'pomEnvs', 'runTests' ], { HOT_SWAP: true });
  test(lateTests.errors.length === 1 && /test and benchmark/.test(lateTests.errors[0]) && lateTests.executed.indexOf('buildJar') === -1, 'pomEnvs then runTests: refused before the build');
  // A source run of test-flagged code is a start-core run, not a test run. Only the refusal is checked: without a
  // JetBrains Runtime here the start still stops, at the JVM check.
  var flagged = run('startCORE', Object.assign({ FLAGS: 'js,java,test' }, JBR21));
  test(! flagged.errors.some(e => /does not apply to/.test(e)), 'start-core with --flags:test and --hot-swap is not refused as a test run: ' + ( flagged.errors[0] || 'ok' ).slice(0, 60));

  // --swap: the manifest is asked for before javac, and the swap runs after it.
  var dir = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'hotswap-order-'));
  var swapAll = run('all', { SWAP: true, HOT_SWAP: true, BUILD_ONLY: true, BUILD_DIR: dir });
  var at = re => swapAll.order.findIndex(o => re.test(o));
  test(at(/^javacParameters$/) !== -1 && at(/^javacParameters$/) < at(/^pmake .*-swapManifest=/) && at(/^pmake .*-swapManifest=/) < at(/^hotSwap$/), '--swap: javacParameters, then javac with -swapManifest, then hotSwap: ' + swapAll.order.filter(o => /javacParameters|pmake|hotSwap/.test(o)).map(o => o.slice(0, 20)).join(' > '));
  test(swapAll.logs.some(o => /^nothing to swap/.test(o)), '--swap with nothing changed says so after the build');
  process.env.FOAM_JAVA_ONLY = '1';
  var swapOnly = run('all', { SWAP: true, HOT_SWAP: true, BUILD_ONLY: true, BUILD_DIR: dir });
  delete process.env.FOAM_JAVA_ONLY;
  test(swapOnly.logs.some(o => /^nothing to swap.*\(Java only\)$/.test(o)), 'a Java-only swap says so on its result line');
  var noSwap = run('all', { HOT_SWAP: true, BUILD_ONLY: true, BUILD_DIR: dir });
  test(noSwap.executed.indexOf('hotSwap') === -1 && ! noSwap.order.some(o => /-swapManifest/.test(o)), 'a build without --swap neither stages nor swaps');
  fs_.rmSync(dir, { recursive: true, force: true });

  var l = load();
  ['startCORETest', 'startCOREJar', 'startCOREJarAsync'].forEach(t => {
    var body = l.poms[0].tasks[t][3].toString();
    test(! /SERVER_JVM_ARGS|SERVER_JAVA_HOME|serverJvmArgs/.test(body + l.poms[0].tasks[t][2]), t + ' never gets hot swap');
  });
}

// ---- the watch mode (--watch): its option and its hooks; the loop itself is tested in testHotSwapLoop.js

// Runs an option's own handler the way the build does, with the globals it sets.
function option(name, arg, globals) {
  var l = load();
  Object.assign(l.ctx, { HOT_SWAP: false, SWAP: false, WATCH: false, LIVE_RELOAD: false, JOURNALS: '', BUILD_ONLY: false }, globals);
  var self = { bool: a => a !== 'false', comma: (a, b) => a ? a + ',' + b : b };
  l.poms[1].options[name][5].call(self, arg);
  return l.ctx;
}

function watching() {
  console.log('watch mode: --watch');
  var w = option('watch', undefined, {});
  test(w.WATCH === true && w.HOT_SWAP === true, '--watch turns on --hot-swap');
  test(w.LIVE_RELOAD === true && w.JOURNALS === 'live', '--watch turns on live reload (the live journal), as -l does');

  // The loop's children reuse the person's flags: one-time work must not run again under a live server.
  var once = [ 'clean', 'cleanAll', 'backupRuntimeJournals', 'deleteRuntimeJournals' ];
  [ [ 'FOAM_SWAP_HERE', '1' ], [ 'FOAM_HAND_BACK', path_.join(BUILD, 'hb.json') ] ].forEach(([ k, v ]) => {
    process.env[k] = v;
    var kid = run('all', { HOT_SWAP: true, BUILD_ONLY: true, CLEAN: true, CLEAN_ALL: true, BACKUP_RUNTIME_JOURNALS: true, DELETE_RUNTIME_JOURNALS: true });
    delete process.env[k];
    var did = kid.executed.filter(n => once.includes(n));
    test(did.length === 0, 'a loop child (' + k + ') runs no clean and no journal backup or delete' + ( did.length ? ': ran ' + did : '' ));
  });
  var person = run('all', { BUILD_ONLY: true, CLEAN: true });
  test(person.executed.indexOf('clean') !== -1, 'a build the person runs still cleans with -c');

  [ [ 'all', { JAR: true } ], [ 'runTests', {} ] ].forEach(([ t, g ]) => {
    var rr = run(t, Object.assign({ HOT_SWAP: true, WATCH: true }, g));
    test(rr.errors.length === 1 && /does not apply to/.test(rr.errors[0]), t + ' with --watch is refused');
  });

  var full = run('all', { HOT_SWAP: true, SWAP: true, BUILD_ONLY: true });
  test(full.order.some(o => /^pmake .*-makers=Java,Maven,Javac /.test(o)), 'a --swap build runs the model step (Java maker) by default');
  process.env.FOAM_JAVA_ONLY = '1';
  var only = run('all', { HOT_SWAP: true, SWAP: true, BUILD_ONLY: true });
  var plainOnly = run('all', { BUILD_ONLY: true });
  delete process.env.FOAM_JAVA_ONLY;
  test(only.order.some(o => /^pmake .*-makers=Maven,Javac /.test(o)), 'a Java-only --swap (FOAM_JAVA_ONLY, set by the loop) skips the model step');
  test(plainOnly.order.some(o => /^pmake .*-makers=Java,Maven,Javac /.test(o)), 'FOAM_JAVA_ONLY does nothing to a build that is not a --swap');

  var src = fs_.readFileSync(path_.join(__dirname, '..', 'JavaTooling.js'), 'utf8');
  test(/CORE_LAUNCHER/.test(src) && ! /WATCH|HotSwapLoop/.test(src), 'JavaTooling has one generic hook, CORE_LAUNCHER, and names no watch setting');
  var launched = run('startCORE', { CORE_LAUNCHER: "node 'x.js' --watch" }, true);
  test(/^node 'x\.js' --watch "java"/.test(launched.commands[0] || ''), 'start-core runs its command line through CORE_LAUNCHER: ' + ( launched.commands[0] || '' ).slice(0, 40));
  var asyncLaunched = run('startCOREAsync', { CORE_LAUNCHER: "node 'x.js' --watch" }, true);
  test(asyncLaunched.errors.length === 1 && /start-core-async/.test(asyncLaunched.errors[0]) && asyncLaunched.spawned.length === 0, 'start-core-async with a CORE_LAUNCHER stops loud instead of starting unwatched');

  if ( ! jbrHome() ) { console.log('  skip the --watch command lines: no JetBrains Runtime'); return; }
  // Task names on the --watch line must not run again in every child: 'deleteRuntimeJournals all --watch' would
  // delete the running server's journals on each save.
  var argvBefore = process.argv;
  process.argv = [ argvBefore[0], 'build.js', '-Jdemo', '-y', 'deleteRuntimeJournals', 'cleanAll', 'all', '--watch' ];
  var wr = run('startCORE', Object.assign({ WATCH: true, BUILD_DIR: path_.join(BUILD, 'with space') }, JBR21));
  process.argv = argvBefore;
  var cmd = wr.commands[0] || '';
  test(/^node '[^']*HotSwapLoop\.js' --watch "/.test(cmd), 'start-core --watch runs CORE through the watch loop: ' + cmd.slice(0, 70));
  test(cmd.indexOf("'-Dfoam.devnotice.dir=" + path_.join(BUILD, 'with space', 'swap', 'notices') + "'") !== -1, 'the server is told the notice folder, quoted for a path with a space');
  var conf = JSON.parse(process.env.FOAM_WATCH_CONFIG || '{}');
  test(conf.buildDir === path_.join(BUILD, 'with space') && Array.isArray(conf.childArgs) && conf.codes && conf.codes.REFUSED === 2 && conf.codes.BUILD_FAILED === 1, 'the loop gets the build folder, the child arguments and the exit codes');
  test(! conf.childArgs.some(a => /^--watch/.test(a)), 'the child arguments leave out --watch');
  test(conf.childArgs.includes('-Jdemo') && ! conf.childArgs.some(a => /^(deleteRuntimeJournals|cleanAll|all)$/.test(a)), 'the child arguments keep the options and drop the task names: ' + conf.childArgs.join(' '));
  // Without service.<name> a page is never told the store exists: no banner, no live reload (found in a real run).
  var grants = fs_.readFileSync(path_.join(__dirname, '..', '..', 'deployment', 'live', 'groupPermissionJunctions.jrl'), 'utf8');
  test([ 'service.devNoticeDAO', 'service.sourceChangeDAO' ].every(p => new RegExp('sourceId:"basicUser",targetId:"' + p.replace('.', '\\.') + '"').test(grants)), 'the live journal lets every signed-in user\'s page reach the notice and source feeds');
  test(conf.childArgs.includes('--hot-swap') && conf.childArgs.includes('-l'), 'and keep what --watch turned on (--hot-swap, -l): the R build must start CORE the same way, through the loop');
  fs_.rmSync(path_.join(BUILD, 'swap-live'), { force: true });
  process.env.FOAM_HAND_BACK = path_.join(BUILD, 'hb.json');
  var hb = run('startCORE', JBR21);
  delete process.env.FOAM_HAND_BACK;
  test(/^node '[^']*HotSwapLoop\.js' --hand-back "/.test(hb.commands[0] || '') && /-Dfoam\.devnotice\.dir=/.test(hb.commands[0] || ''), 'the R build (FOAM_HAND_BACK) hands its CORE command line back to the loop, notice folder included');
  test(fs_.existsSync(path_.join(BUILD, 'swap-live')), 'the R build marks the classes live, so the next swap is not refused as stale');
  var noJbr = run('startCORE', { HOT_SWAP: true, WATCH: true, SERVER_JAVA_HOME: '/nowhere' });
  test(noJbr.errors.length === 1 && noJbr.commands.length === 0, '--watch without a JetBrains Runtime stops before any server starts');
  test(! /installJbr/.test(fs_.readFileSync(path_.join(__dirname, '..', 'HotSwapLoop.js'), 'utf8')), 'the loop names no installJbr (not on this branch)');
}

// ---- the commands an agent runs against a running loop: --swap, hotRestart, stopWatch, swapStatus

// Starts the stand-in loop (fakeWatchLoop.js) for a build folder and writes its pid as the loop's.
function fakeLoopFor(dir, answers, port) {
  var p = child_.spawn(process.execPath, [ path_.join(__dirname, 'fakeWatchLoop.js'), dir, JSON.stringify(answers) ].concat(port ? [ String(port) ] : []), { stdio: 'ignore' });
  fs_.mkdirSync(path_.join(dir, 'swap'), { recursive: true });
  fs_.writeFileSync(path_.join(dir, 'swap', 'loop.pid'), String(p.pid));
  sleep(300);
  return p;
}

function commands() {
  console.log('commands for agents: --swap, hotRestart, stopWatch, swapStatus');
  var dir = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'hotswap-cmd-'));
  var g = { BUILD_DIR: dir };

  var none = run('swapStatus', g);
  test(none.exits[0] === 1 && none.logs.includes('no watch loop is running'), 'swapStatus with no loop: says so, exit 1');
  var noRestart = run('hotRestart', g);
  test(noRestart.exits[0] === 1 && noRestart.logs.some(l => /no watch loop is running: start one with \.\/build\.sh -T\+HotSwap --watch/.test(l)), 'hotRestart with no loop names the command that starts one');
  var noStop = run('stopWatch', g);
  test(noStop.exits.length === 0 && noStop.logs.includes('no watch loop is running'), 'stopWatch with no loop: nothing to stop, exit 0');

  var port = 18000 + ( process.pid % 1000 );
  var loop = fakeLoopFor(dir, {
    swap:    { code: 2, lines: [ 'compiling', 'restart needed (new field in Issue)' ] },
    restart: { code: 0, lines: [ 'restarted' ], port: String(port) },
    quit:    { code: 0, lines: [ 'the watch loop and its server stopped' ] }
  }, port);
  try {
    fs_.writeFileSync(path_.join(dir, 'swap', 'state'), 'restart needed (new field in Issue)\nrestart needed: yes\n');
    var st = run('swapStatus', g);
    test(st.exits[0] === 2 && st.logs.includes('restart needed (new field in Issue)') && st.logs.includes('restart needed: yes'), 'swapStatus: the last result and restart needed, exit 2');
    fs_.writeFileSync(path_.join(dir, 'swap', 'state'), 'swapped 1 classes in 2.0 s\nrestart needed: no\n');
    var ok = run('swapStatus', g);
    test(ok.exits.length === 0 && ok.logs.includes('restart needed: no'), 'swapStatus with nothing needed: exit 0');

    var routed = run('all', Object.assign({ HOT_SWAP: true, SWAP: true, BUILD_ONLY: true }, g));
    test(routed.exits[0] === 2 && routed.logs.includes('restart needed (new field in Issue)'), '--swap with a loop running: the loop swaps, its answer and exit code come back (2)');
    test(! routed.order.some(o => /^pmake /.test(o)), 'and nothing is built a second time here');

    process.env.FOAM_SWAP_HERE = '1';
    var here = run('all', Object.assign({ HOT_SWAP: true, SWAP: true, BUILD_ONLY: true }, g));
    delete process.env.FOAM_SWAP_HERE;
    test(here.exits.indexOf(2) === -1 && here.order.some(o => /^pmake /.test(o)), 'the loop\'s own child (FOAM_SWAP_HERE) builds here and never asks the loop');

    var restarted = run('hotRestart', g);
    test(restarted.exits.length === 0 && restarted.logs.includes('restarted: the server answers on :' + port), 'hotRestart waits until the server answers, on the port the loop names');

    var stopped = run('stopWatch', g);
    test(stopped.exits.length === 0 && stopped.logs.includes('the watch loop and its server stopped'), 'stopWatch asks the loop to stop and says when it has');
  } finally { loop.kill(); }

  fs_.writeFileSync(path_.join(dir, 'swap', 'loop.pid'), '99999999');
  var stale = run('all', Object.assign({ HOT_SWAP: true, SWAP: true, BUILD_ONLY: true }, g));
  test(stale.logs.includes('no watch loop is running: building and swapping here') && stale.order.some(o => /^pmake /.test(o)), 'a stale loop pid: --swap says so and builds and swaps here');
  fs_.rmSync(dir, { recursive: true, force: true });
}

// ---- getting a JetBrains Runtime

// Lines from a real release's notes (jbr-release-25.0.5.1b508.47): the plain SDK must win over the JBR alone,
// fastdebug, FreeType, JCEF and debug-symbol builds.
var NOTES = [
  '| osx-aarch64 | **JBR (vanilla, bundled by default)** | [jbr-25.0.5.1-osx-aarch64-b508.47.tar.gz](https://cache-redirector.jetbrains.com/intellij-jbr/jbr-25.0.5.1-osx-aarch64-b508.47.tar.gz) | [checksum](https://cache-redirector.jetbrains.com/intellij-jbr/jbr-25.0.5.1-osx-aarch64-b508.47.tar.gz.checksum) |',
  '| osx-aarch64 | JBRSDK debug symbols | [x](https://cache-redirector.jetbrains.com/intellij-jbr/jbrsdk-25.0.5.1-osx-aarch64-b508.47_diz.tar.gz) |',
  '| osx-aarch64 | JBRSDK (fastdebug) | [x](https://cache-redirector.jetbrains.com/intellij-jbr/jbrsdk-25.0.5.1-osx-aarch64-fastdebug-b508.47.tar.gz) |',
  '| osx-aarch64 | JBRSDK with JCEF | [x](https://cache-redirector.jetbrains.com/intellij-jbr/jbrsdk_jcef-25.0.5.1-osx-aarch64-b508.47.tar.gz) |',
  '| osx-aarch64 | JBRSDK | [jbrsdk-25.0.5.1-osx-aarch64-b508.47.tar.gz](https://cache-redirector.jetbrains.com/intellij-jbr/jbrsdk-25.0.5.1-osx-aarch64-b508.47.tar.gz) | [checksum](https://cache-redirector.jetbrains.com/intellij-jbr/jbrsdk-25.0.5.1-osx-aarch64-b508.47.tar.gz.checksum) |',
  '| linux-x64 | JBRSDK | [jbrsdk-25.0.5.1-linux-x64-b508.47.tar.gz](https://cache-redirector.jetbrains.com/intellij-jbr/jbrsdk-25.0.5.1-linux-x64-b508.47.tar.gz) | [checksum](https://cache-redirector.jetbrains.com/intellij-jbr/jbrsdk-25.0.5.1-linux-x64-b508.47.tar.gz.checksum) |'
].join('\n');

function gettingJbr() {
  console.log('getting a JetBrains Runtime');
  var base = 'https://cache-redirector.jetbrains.com/intellij-jbr/';
  test(hs.jbrSdkUrl(NOTES, 'darwin', 'arm64') === base + 'jbrsdk-25.0.5.1-osx-aarch64-b508.47.tar.gz', 'mac arm: the plain SDK link, not the JBR, fastdebug, JCEF or symbols');
  test(hs.jbrSdkUrl(NOTES, 'linux', 'x64') === base + 'jbrsdk-25.0.5.1-linux-x64-b508.47.tar.gz', 'linux x64: its own link');
  test(hs.jbrSdkUrl(NOTES, 'linux', 'arm64') === null && hs.jbrSdkUrl(NOTES, 'win32', 'x64') === null, 'no link for this machine: null (a message, not a wrong download)');

  var home = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'hotswap-jbr-'));
  var jbr = hs.JBR_DIR(home);
  test(hs.findJbr(jbr) === null, 'no ~/jbr: none found');
  [ 'jbrsdk-21.0.11-osx-aarch64-b1163.125', 'jbrsdk-25.0.5.1-osx-aarch64-b508.47' ].forEach(n => {
    fs_.mkdirSync(path_.join(jbr, n, 'Contents', 'Home', 'bin'), { recursive: true });
    fs_.writeFileSync(path_.join(jbr, n, 'Contents', 'Home', 'bin', 'java'), '');
  });
  var newest = path_.join(jbr, 'jbrsdk-25.0.5.1-osx-aarch64-b508.47', 'Contents', 'Home');
  test(hs.findJbr(jbr) === newest, 'the mac layout (<name>/Contents/Home) is found, the newest first');
  var leftover = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'hotswap-jbr-'));
  fs_.mkdirSync(path_.join(leftover, 'jbr', '.unpacking', 'jbrsdk-99-b1', 'bin'), { recursive: true });
  fs_.writeFileSync(path_.join(leftover, 'jbr', '.unpacking', 'jbrsdk-99-b1', 'bin', 'java'), '');
  test(hs.findJbr(hs.JBR_DIR(leftover)) === null, 'a runtime left in .unpacking (an unpack that stopped) is never taken as installed');
  fs_.rmSync(leftover, { recursive: true, force: true });

  var picked = run('pomEnvs', { HOT_SWAP: true, HOME_DIR: home });
  test(picked.errors.length === 0 && picked.serverJavaHome === newest, '--hot-swap without --server-java-home runs on the JetBrains Runtime in ~/jbr');
  test(run('pomEnvs', { HOT_SWAP: true, HOME_DIR: home, SERVER_JAVA_HOME: '/my/jdk' }).serverJavaHome === '/my/jdk', '--server-java-home wins over ~/jbr');
  test(run('pomEnvs', { HOT_SWAP: false, HOME_DIR: home }).serverJavaHome === '', 'without --hot-swap, ~/jbr is not used');

  test(run('installJbr', { HOME_DIR: home }).logs.some(l => /already in .*b508\.47/.test(l)), 'installJbr with one in ~/jbr: nothing to do');

  // installJbr with the network faked: the release notes, the download, the checksum.
  var empty = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'hotswap-jbr-'));
  // tar unpacks one folder with bin/java into its -C target, or fails halfway.
  var install = (checksumOf, tarFails) => {
    var cmds = [];
    var r = run('installJbr', { HOME_DIR: empty }, false, { execSync: c => {
      cmds.push(c);
      if ( /api\.github\.com/.test(c) ) return JSON.stringify({ body: NOTES });
      var out = /-o '([^']+)'/.exec(c);
      if ( out ) { fs_.writeFileSync(out[1], 'the download'); return ''; }
      var tar = /^tar -xzf '[^']+' -C '([^']+)'$/.exec(c);
      if ( tar ) {
        fs_.mkdirSync(path_.join(tar[1], 'jbrsdk-25.0.5.1-b508.47', 'bin'), { recursive: true });
        fs_.writeFileSync(path_.join(tar[1], 'jbrsdk-25.0.5.1-b508.47', 'bin', 'java'), '');
        if ( tarFails ) throw new Error('tar: Unexpected EOF in archive');
        return '';
      }
      if ( /\.checksum'$/.test(c) ) return checksumOf(path_.join(hs.JBR_DIR(empty), 'jbrsdk-' + ( process.platform === 'darwin' ? '25.0.5.1-osx-aarch64' : '25.0.5.1-linux-x64' ) + '-b508.47.tar.gz')) + '  name.tar.gz\n';
      return '';
    } });
    r.cmds = cmds;
    return r;
  };
  var machine = hs.jbrSdkUrl(NOTES, process.platform, process.arch);
  if ( ! machine ) { console.log('  skip the install flow: the sample notes have no link for this machine'); }
  else {
    var bad = install(() => 'f'.repeat(128));
    test(bad.errors.length === 1 && /does not match its SHA-512/.test(bad.errors[0]) && ! bad.cmds.some(c => /^tar /.test(c)) && fs_.readdirSync(hs.JBR_DIR(empty)).length === 0, 'a download with the wrong SHA-512 is deleted, never unpacked');
    var half = install(f => hs.sha512(f), true);
    test(half.errors.length === 1 && /unpack.*stopped.*nothing installed/i.test(half.errors[0]) && hs.findJbr(hs.JBR_DIR(empty)) === null && fs_.readdirSync(hs.JBR_DIR(empty)).length === 0, 'an unpack that stops halfway installs nothing and leaves nothing behind, so the next run starts clean: ' + half.errors.join(' | '));
    var good = install(f => hs.sha512(f));
    test(good.errors.length === 0 && good.cmds.some(c => /^tar -xzf '.*jbrsdk-.*\.tar\.gz' -C '.*\/jbr\/\.unpacking'$/.test(c)), 'a download with the right SHA-512 is unpacked into ~/jbr/.unpacking first');
    test(hs.findJbr(hs.JBR_DIR(empty)) === path_.join(hs.JBR_DIR(empty), 'jbrsdk-25.0.5.1-b508.47') && fs_.readdirSync(hs.JBR_DIR(empty)).join() === 'jbrsdk-25.0.5.1-b508.47', 'then moved into ~/jbr whole; the archive and .unpacking are gone');
    test(good.cmds[1] === "curl -fL --progress-bar -o '" + path_.join(hs.JBR_DIR(empty), path_.basename(machine)) + "' '" + machine + "'", 'it downloads the SDK for this machine');
  }
  [ home, empty ].forEach(d => fs_.rmSync(d, { recursive: true, force: true }));
}

function pendingFlow() {
  console.log('pending list and stale mark');
  var dir = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'hotswap-pend-'));
  fs_.writeFileSync(path_.join(dir, 'swap-stale'), '');
  fs_.writeFileSync(path_.join(dir, 'swap-manifest'), 'A.class\n');
  var r = run('hotSwap', { BUILD_DIR: dir, HOT_SWAP: true, SERVER_JAVA_HOME: '' });
  test(r.exits[0] === 2 && fs_.existsSync(path_.join(dir, 'swap-manifest')), 'after a build without --swap the swap asks for a restart (exit 2) and keeps the list');
  test(r.logs.some(l => /^restart needed \(a build without --swap changed classes\)/.test(l)), 'the stale refusal says restart needed and why: ' + r.logs.join(' | '));
  fs_.rmSync(path_.join(dir, 'swap-stale'));
  fs_.writeFileSync(path_.join(dir, 'swap-manifest'), '');
  var none = run('hotSwap', { BUILD_DIR: dir, HOT_SWAP: true });
  test(none.exits.length === 0 && none.errors.length === 0, 'an empty list is nothing to do');
  test(none.logs.some(l => /^nothing to swap: no class changed \(\d+\.\d s\)$/.test(l)), 'an empty list says so, with the time: ' + none.logs.join(' | '));
  fs_.rmSync(dir, { recursive: true, force: true });
}

// ---- smoke: swap one method body in a live JBR

function jbrHome() {
  var start = process.env.HOTSWAP_JBR || path_.join(os_.homedir(), 'jbr');
  var look = (d, n) => {
    if ( fs_.existsSync(path_.join(d, 'bin', 'java')) ) return d;
    if ( n === 0 ) return null;
    var names; try { names = fs_.readdirSync(d); } catch (e) { return null; }
    for ( var i = 0 ; i < names.length ; i++ ) { var f = look(path_.join(d, names[i]), n - 1); if ( f ) return f; }
    return null;
  };
  return look(start, 3);
}

// The class file version this JetBrains Runtime runs (65 for Java 21).
function jbrClassVersion(home) {
  var out = child_.spawnSync(path_.join(home, 'bin', 'java'), [ '-XshowSettings:properties', '-version' ], { encoding: 'utf8' });
  return Number(/java\.class\.version = (\d+)/.exec(out.stderr + out.stdout)[1]);
}

function sleep(ms) { child_.spawnSync('sleep', [String(ms / 1000)]); }

function smoke() {
  console.log('smoke: swap a method body in a live JBR');
  var jbr = jbrHome();
  if ( process.env.HOTSWAP_SMOKE === 'off' ) { console.log('  skip: HOTSWAP_SMOKE=off'); return; }
  if ( ! jbr ) { console.log('  skip: no JetBrains Runtime (set HOTSWAP_JBR)'); return; }
  var dir = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'hotswap-'));
  var classes = path_.join(dir, 'classes');
  var javac = path_.join(jbr, 'bin', 'javac');
  // Main has no static initializer of its own; its base class has one, as an app's subclass of foam.util.StringUtil has.
  var src = v => 'class Base { static String b = new String("b"); }\n' +
    'public class Main extends Base { static int value() { return ' + v + '; }\n' +
    'public static void main(String[] a) throws Exception { while ( true ) { System.out.println("value=" + value()); Thread.sleep(200); } } }\n';
  fs_.mkdirSync(classes);
  fs_.writeFileSync(path_.join(dir, 'Main.java'), src(1));
  child_.execFileSync(javac, ['-d', classes, path_.join(dir, 'Main.java')]);
  var port = 18000 + Math.floor(Math.random() * 1000);
  var jvm = hs.serverJvm({ hotSwap: true, javaHome: jbr, debugPort: port, platform: process.platform });
  var out = path_.join(dir, 'out.txt');
  var fd = fs_.openSync(out, 'w');
  var server = child_.spawn(jvm.java, jvm.args.concat(['-cp', classes, 'Main']), { stdio: ['ignore', fd, fd] });
  try {
    var up = false;
    for ( var i = 0 ; i < 50 && ! up ; i++ ) { sleep(200); up = /value=1/.test(fs_.readFileSync(out, 'utf8')); }
    test(up, 'the server JVM started with the swap flag and the agent');

    var manifest = path_.join(dir, 'manifest');
    fs_.writeFileSync(path_.join(dir, 'Main.java'), src(2));
    child_.execFileSync(javac, ['-d', classes, path_.join(dir, 'Main.java')]);
    fs_.writeFileSync(manifest, 'Main.class\n');
    var r = hs.swapClasses({ java: jvm.java, port: port, classesDir: classes, manifest: manifest });
    test(r.code === 0 && /^swapped 1 classes in \d+\.\d s$/.test(r.message), 'swap answers with count and time: ' + r.message);
    sleep(600);
    var lines = fs_.readFileSync(out, 'utf8').trim().split('\n');
    test(lines[lines.length - 1] === 'value=2' && lines.indexOf('value=1') !== -1, 'the same running process now prints the new value');

    // a static method added to a class with no static initializer (a util class): live at once, no restart
    fs_.writeFileSync(path_.join(dir, 'Main.java'), src(2).replace('static int value()', 'static String probe() { return "p"; } static int value()'));
    child_.execFileSync(javac, ['-d', classes, path_.join(dir, 'Main.java')]);
    var noInit = hs.swapClasses({ java: jvm.java, port: port, classesDir: classes, manifest: manifest }).message;
    test(! /restart needed/.test(noInit), 'a static method added to a class with no static initializer needs no restart: ' + noInit.split('\n').pop());

    // a field added: the swap works, and says static initializers did not run
    fs_.writeFileSync(path_.join(dir, 'Main.java'), src(2).replace('static int value', 'static int extra = 5; static int value'));
    child_.execFileSync(javac, ['-d', classes, path_.join(dir, 'Main.java')]);
    var f = hs.swapClasses({ java: jvm.java, port: port, classesDir: classes, manifest: manifest });
    var fl = f.message.split('\n');
    test(f.code === 0 && /^swapped 1 classes in /.test(fl[0]) && /^restart needed \(.* in Main\): the code is built but not live; restart the server$/.test(fl[fl.length - 1]), 'a field added is swapped, and the last line says restart needed: ' + fl[fl.length - 1]);

    // an instance field and method, a static method and a new literal in a method: live at once, no restart
    var swapSrc = text => {
      fs_.writeFileSync(path_.join(dir, 'Main.java'), text);
      child_.execFileSync(javac, ['-d', classes, path_.join(dir, 'Main.java')]);
      return hs.swapClasses({ java: jvm.java, port: port, classesDir: classes, manifest: manifest }).message;
    };
    var withStatics = 'static int extra = 5; static final String C = "one"; static String S = new String("s1"); ';
    swapSrc(src(2).replace('static int value', withStatics + 'static int value'));
    var live = swapSrc(src(2).replace('static int value', withStatics + 'int inst = 3; int m() { return inst; } static String lit() { return "new literal"; } static int value'));
    test(! /restart needed/.test(live), 'instance members, a static method and a new literal in a method need no restart: ' + live.split('\n').pop());
    var value = swapSrc(src(2).replace('static int value', withStatics.replace('"one"', '"two"') + 'static int value'));
    test(/restart needed \(static values changed in Main\)/.test(value), 'a changed static final constant says restart needed: ' + value.split('\n').pop());
    var clinit = swapSrc(src(2).replace('static int value', withStatics.replace('"s1"', '"s2"').replace('"two"', '"one"') + 'static int value'));
    test(/restart needed \(static values changed in Main\)/.test(clinit), 'a changed static initializer says restart needed: ' + clinit.split('\n').pop());
    // pool text is modified UTF-8: a constant holding a character past the BMP and a \0 still reads as unchanged
    var odd = 'static final String E = "\\uD83D\\uDE00 \\u0000"; ';
    swapSrc(src(2).replace('static int value', odd + 'static int value'));
    var oddBody = swapSrc(src(5).replace('static int value', odd + 'static int value'));
    test(! /restart needed/.test(oddBody), 'a method body changed beside a constant holding an emoji and \\0 needs no restart: ' + oddBody.split('\n').pop());

    // classes built for a newer Java than the server runs: the JVM refuses them. (A JetBrains Runtime
    // swaps even a changed superclass in some cases, so a class file version is the sure refusal.)
    var newer = process.env.HOTSWAP_NEWER_JAVAC || '/Library/Java/JavaVirtualMachines/jdk-24.jdk/Contents/Home/bin/javac';
    var newerRelease = fs_.existsSync(newer) ? Number(/javac (\d+)/.exec(child_.execFileSync(newer, [ '-version' ], { encoding: 'utf8' }))[1]) : 0;
    if ( newerRelease + 44 > jbrClassVersion(jbr) ) {
      fs_.writeFileSync(path_.join(dir, 'Main.java'), src(3));
      child_.execFileSync(newer, ['--release', String(newerRelease), '-d', classes, path_.join(dir, 'Main.java')]);
      fs_.writeFileSync(path_.join(dir, 'swap-manifest'), 'Main.class\n');
      var task = { BUILD_DIR: dir, HOT_SWAP: true, SERVER_JAVA_HOME: jbr, DEBUG_PORT: port };
      // the task reads BUILD_DIR/classes
      var refused = run('hotSwap', task);
      test(/^restart needed \(the JVM refused the swap: /.test(refused.logs[refused.logs.length - 1] || ''), 'a refusal says restart needed and the JVM reason: ' + ( refused.logs[refused.logs.length - 1] || '' ).slice(0, 90));
      test(refused.exits[0] === 2 && fs_.readFileSync(path_.join(dir, 'swap-manifest'), 'utf8') === 'Main.class\n', 'a refused swap exits 2 and the class stays on the pending list');
      // fixed: the next swap sends it, and clears the list
      fs_.writeFileSync(path_.join(dir, 'Main.java'), src(4));
      child_.execFileSync(javac, ['-d', classes, path_.join(dir, 'Main.java')]);
      var again = run('hotSwap', task);
      sleep(600);
      var out2 = fs_.readFileSync(out, 'utf8').trim().split('\n');
      test(again.exits.length === 0 && ! fs_.existsSync(path_.join(dir, 'swap-manifest')) && out2[out2.length - 1] === 'value=4', 'the next swap sends it and clears the list: server prints ' + out2[out2.length - 1]);
    } else {
      console.log('  skip refusal: no javac newer than this JetBrains Runtime (set HOTSWAP_NEWER_JAVAC)');
    }
  } finally {
    server.kill('SIGKILL');
    var gone = hs.swapClasses({ java: jvm.java, port: port, classesDir: classes, manifest: path_.join(dir, 'manifest') });
    test(gone.code === 3 && /cannot attach/.test(gone.message) && /another debugger may be attached/.test(gone.message), 'after the server stops: cannot attach, in words');
    fs_.rmSync(dir, { recursive: true, force: true });
  }
}

function main() {
  serverJvm();
  jvmCheck();
  answers();
  wiring();
  watching();
  commands();
  pendingFlow();
  gettingJbr();
  smoke();
  [ BUILD, NO_HOME ].forEach(d => fs_.rmSync(d, { recursive: true, force: true }));
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exitCode = failures ? 1 : 0;
}

if ( require.main === module ) main();
