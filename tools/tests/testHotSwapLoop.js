#!/usr/bin/env node
/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// Tests for the watch loop's decisions (tools/HotSwapLoop.js), with a fake clock and a fake child: no processes, no files.
//
// Usage: node foam3/tools/tests/testHotSwapLoop.js

var fs_   = require('fs');
var os_   = require('os');
var path_ = require('path');
var EventEmitter = require('events');
var loopFile = path_.join(__dirname, '..', 'HotSwapLoop.js');

var passes = 0, failures = 0;
function test(ok, message) {
  if ( ok ) { passes++; console.log('  ok   ' + message); }
  else      { failures++; console.log('  FAIL ' + message); }
}

// The exit codes are HotSwapTooling's; the loop is handed them, as the tooling does.
var CODES = { BUILD_FAILED: 1, REFUSED: 2 };

// A clock whose time moves only when a test says so.
function fakeClock() {
  var now = 0, timers = [], next = 1;
  return {
    setTimeout:   (fn, ms) => { var id = next++; timers.push({ id: id, at: now + ms, fn: fn }); return id; },
    clearTimeout: id => { timers = timers.filter(t => t.id !== id); },
    tick: ms => {
      now += ms;
      timers.filter(t => t.at <= now).sort((a, b) => a.at - b.at).forEach(t => { timers = timers.filter(x => x !== t); t.fn(); });
    }
  };
}

// A loop with recorders for everything it does.
function fakeLoop(extra) {
  var { createLoop } = require(loopFile);
  var clock = fakeClock(), r = { clock: clock, children: [], notices: [], states: [], logs: [] };
  r.loop = createLoop(Object.assign({
    clock: clock,
    codes: CODES,
    startChild: env => { r.children.push(env); },
    restartServer: () => { r.restarts = ( r.restarts || 0 ) + 1; },
    writeNotice: n => r.notices.push(n),
    writeState:  s => r.states.push(s),
    log:         m => r.logs.push(m)
  }, extra));
  return r;
}

function kinds() {
  console.log('which saves count');
  var { kindOf } = require(loopFile);
  test(kindOf('src/a/B.java') === 'swap', 'a .java save swaps');
  test(kindOf('src/a/B.js') === 'swap', 'a .js save swaps (fast Java writes no Java for a view)');
  test(kindOf('src/x/pom.js') === 'swap' && kindOf('pom.js', '/no/such/root') === 'swap', 'a source pom.js only lists files: it swaps');
  test(kindOf('deployment/x/pom.js') === 'restart' && kindOf('app/deployment/pom.js') === 'restart', 'a pom.js under deployment/ lists journals: it needs a restart');
  test(kindOf('deployment/x/mypom.js') === 'swap', 'only a file named pom.js counts');
  test(kindOf('journals/x.jrl') === 'restart', 'a .jrl save needs a restart');
  test(kindOf('README.md') === null, 'other files do nothing');
  test(kindOf('build/x.js') === null, 'the build folder is skipped');
  test(kindOf('.git/x.js') === null && kindOf('src/.cache/x.js') === null, 'folders that start with a dot are skipped');
  test(kindOf('node_modules/x.js') === null && kindOf('tools/node_modules/x.java') === null, 'node_modules is skipped');
  test(kindOf(path_.join('src', 'a', 'B.java')) === 'swap', 'a path with this platform\'s separator works');
  var proj = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'kinds-'));
  try {
    fs_.mkdirSync(path_.join(proj, 'src'));
    fs_.writeFileSync(path_.join(proj, 'pom.js'), "foam.POM({ name: 'app', javaDependencies: [ 'a:b:1' ] });");
    fs_.writeFileSync(path_.join(proj, 'src', 'pom.js'), "foam.POM({ name: 'src', files: [ { name: 'A' } ] });");
    test(kindOf('pom.js', proj) === 'restart', 'a pom.js that declares javaDependencies needs a restart: a new jar is not on the running classpath');
    test(kindOf('src/pom.js', proj) === 'swap', 'a pom.js that only lists files, read from the root, swaps');
    var jars = new Map();
    test(kindOf('pom.js', proj, jars) === 'restart', 'the loop remembers that this pom.js declares jars');
    fs_.writeFileSync(path_.join(proj, 'pom.js'), "foam.POM({ name: 'app' });");
    test(kindOf('pom.js', proj, jars) === 'restart', 'a save that takes javaDependencies out needs a restart too: the old jar is still on the classpath');
    test(kindOf('pom.js', proj, jars) === 'swap', 'the next save of that pom.js, with no jars before or after, swaps');
  } finally {
    fs_.rmSync(proj, { recursive: true, force: true });
  }
}

function debounce() {
  console.log('quiet period and one child at a time');
  var r = fakeLoop();
  r.loop.saved('src/A.java'); r.clock.tick(100);
  r.loop.saved('src/B.java'); r.clock.tick(100);
  r.loop.saved('src/C.java'); r.clock.tick(499);
  test(r.children.length === 0, 'no child while saves keep coming');
  r.clock.tick(1);
  test(r.children.length === 1, 'one child after 500 ms of quiet');
  test(r.children[0] && r.children[0].FOAM_SWAP_HERE === '1', 'the child builds here, never asks the loop');

  r.loop.saved('src/D.java'); r.clock.tick(500);
  r.loop.saved('src/E.java'); r.clock.tick(500);
  r.loop.saved('src/F.java'); r.clock.tick(500);
  test(r.children.length === 1, 'saves during a child start no second child');
  r.loop.childDone(0, [ 'swapped 1 classes in 4.1 s' ]);
  test(r.children.length === 2, 'exactly one more child after it');
  r.loop.childDone(0, [ 'nothing to swap: no class changed (3.2 s)' ]);
  test(r.children.length === 2, 'and none after that');

  r.loop.saved('README.md'); r.clock.tick(600);
  test(r.children.length === 2, 'a save that does not count starts nothing');
}

function results() {
  console.log('results, notices and state');
  var r = fakeLoop();
  r.loop.saved('src/A.java'); r.clock.tick(500);
  r.loop.childDone(0, [ 'compiling', 'swapped 1 classes in 4.1 s' ]);
  test(r.notices.length === 1 && r.notices[0].kind === 'info' && r.notices[0].message === 'swapped 1 classes in 4.1 s' && r.notices[0].command === '', 'a swap that changed classes writes an info notice with the result line');
  test(last(r.states).line === 'swapped 1 classes in 4.1 s' && last(r.states).restartNeeded === false, 'state keeps the result line, no restart needed');

  r.loop.saved('src/Issue.js'); r.clock.tick(500);
  r.loop.childDone(2, [ 'restart needed (new or removed fields or methods in Issue)' ]);
  test(r.notices.length === 2, 'a refused swap writes one notice');
  test(r.notices[1] && r.notices[1].message === 'restart needed (new or removed fields or methods in Issue)', 'the notice has the reason');
  test(r.notices[1] && r.notices[1].command === './build.sh -T+HotSwap hotRestart', 'and the foam3 command to run');
  test(r.notices[1] && r.notices[1].kind === 'restart', 'of kind restart');
  test(last(r.states).restartNeeded === true, 'state says restart needed');
  test(r.logs.some(l => /press R or run \.\/build\.sh -T\+HotSwap hotRestart/.test(l)), 'the terminal names the key and the command');

  r.loop.saved('src/A.java'); r.clock.tick(500);
  r.loop.childDone(0, [ 'swapped 1 classes in 3.0 s' ]);
  test(last(r.states).restartNeeded === true, 'a later swap does not clear it: the server still has the old shape');
  test(r.notices.length === 3 && last(r.notices).kind === 'info' && last(r.notices).message === 'swapped 1 classes in 3.0 s', 'a good swap while a restart is needed sends its info, not the restart again: a banner the person closed stays closed');

  var back = fakeLoop();
  back.loop.saved('src/Issue.js'); back.clock.tick(500);
  back.loop.childDone(2, [ 'restart needed (static values changed in Issue)' ]);
  back.loop.saved('src/Issue.java'); back.clock.tick(500);
  back.loop.childDone(1, [ 'Issue.java:26: error: \';\' expected' ]);
  back.loop.saved('src/Issue.java'); back.clock.tick(500);
  back.loop.childDone(0, [ 'nothing to swap: none of the 1 changed classes is loaded in the server yet (2.0 s)' ]);
  var n3 = back.notices.slice(-3);
  test(n3[0].kind === 'restart' && n3[1].kind === 'error' && n3[2].kind === 'restart' && n3[2].message === 'restart needed (static values changed in Issue)', 'restart needed, then an error, then a fix: the restart reminder comes back');

  var quiet = fakeLoop();
  quiet.loop.saved('src/A.java'); quiet.clock.tick(500);
  quiet.loop.childDone(0, [ 'nothing to swap: no class changed (3.2 s)' ]);
  test(quiet.notices.length === 0, 'nothing to swap writes no notice');

  var rooted = fakeLoop({ root: '/proj' });
  rooted.loop.saved('src/A.java'); rooted.clock.tick(500);
  rooted.loop.childDone(1, [ 'INFO building', '/proj/src/x/StringUtil.java:26: error: \';\' expected' + ' '.repeat(10) + 'x'.repeat(300) ]);
  test(last(rooted.notices).message.startsWith('build failed, nothing swapped: src/x/StringUtil.java:26: error: \';\' expected') && last(rooted.notices).message.length === 'build failed, nothing swapped: '.length + 200, 'the error notice has the path relative to the project root, cut to 200 characters');

  var shape = fakeLoop();
  shape.loop.saved('src/Issue.js'); shape.clock.tick(500);
  shape.loop.childDone(0, [ 'restart needed (new or removed fields or methods in Issue): the code is built but not live; restart the server', ' \u001b[0;0m' ]);
  test(shape.notices.length === 1 && /^restart needed \(new or removed fields or methods in Issue\)/.test(shape.notices[0].message), 'a shape change ends "restart needed" with exit 0: it still writes the notice');
  test(last(shape.states).restartNeeded === true, 'and state says restart needed');
  var colour = fakeLoop();
  colour.loop.saved('src/A.java'); colour.clock.tick(500);
  colour.loop.childDone(0, [ '\u001b[0;32mINFO :: Starting Task :: genJava\u001b[0;0m', 'swapped 1 classes in 2.2 s (Java only)', ' \u001b[0;0m', '' ]);
  test(last(colour.states).line === 'swapped 1 classes in 2.2 s (Java only)', 'state keeps the result line, not the colour codes after it: ' + JSON.stringify(last(colour.states).line));

  r.loop.saved('src/A.java'); r.clock.tick(500);
  r.loop.childDone(1, [ 'compiling', 'ERROR: Foo.java:3: missing ;', 'ERROR: Foo.java:9: other' ]);
  test(r.logs.includes('build failed, nothing swapped: ERROR: Foo.java:3: missing ;'), 'a failed build says so with its first error line');
  var failedNotice = last(r.notices);
  test(failedNotice.kind === 'error' && failedNotice.message === 'build failed, nothing swapped: ERROR: Foo.java:3: missing ;' && failedNotice.command === '', 'and writes an error notice with the first error line');
  test(r.notices.filter(n => n.kind === 'error').length === 1, 'one error notice, not one per error line');
  var fixed = fakeLoop();
  [ 1, 0, 0 ].forEach(code => {
    fixed.loop.saved('src/A.java'); fixed.clock.tick(500);
    fixed.loop.childDone(code, code ? [ 'A.java:3: error: \';\' expected' ] : [ 'nothing to swap: no class changed (3.0 s)' ]);
  });
  test(fixed.notices.length === 2 && fixed.notices[0].kind === 'error', 'a failed build, then two good ones with nothing to swap: two notices');
  test(fixed.notices[1].kind === 'info' && fixed.notices[1].message === 'nothing to swap: no class changed (3.0 s)', 'the good build after the failed one sends an info, which replaces the error; the next sends none');
  var attach = fakeLoop();
  [ 1, 3, 0 ].forEach(code => {
    attach.loop.saved('src/A.java'); attach.clock.tick(500);
    attach.loop.childDone(code, code === 1 ? [ 'A.java:3: error: \';\' expected' ] : code === 3 ? [ 'cannot attach to 127.0.0.1:8000' ] : [ 'nothing to swap: no class changed (3.0 s)' ]);
  });
  test(attach.notices[1] && attach.notices[1].kind === 'error' && attach.notices[1].message === 'cannot attach to 127.0.0.1:8000', 'a swap that cannot attach is an error in the page too, with its line');
  test(attach.notices.length === 3 && attach.notices[2].kind === 'info', 'and the next good build still replaces it: a failure other than the build keeps the page told');

  var node = fakeLoop({ root: '/proj' });
  node.loop.saved('src/x/Thing.js'); node.clock.tick(500);
  node.loop.childDone(1, [
    'Error Loading: /proj/src/x/pom.js', '/proj/src/x/Thing.js:184', '      label: \'R4\',,,', '                 ^',
    'SyntaxError: Unexpected token \',\'', '    at wrapSafe (node:internal/modules/cjs/loader:1662:18)',
    'Error Loading: /proj/pom.js', 'ERROR :: [pmake] Unable to load POM /proj/pom.js' ]);
  test(last(node.notices).message === 'build failed, nothing swapped: src/x/Thing.js:184: SyntaxError: Unexpected token \',\'', 'a .js syntax error names the file, the line and the error, not "Error Loading": ' + last(node.notices).message);
  test(node.logs.includes('build failed, nothing swapped: src/x/Thing.js:184: SyntaxError: Unexpected token \',\''), 'and the terminal says the same');

  [ 3, 4, 5 ].forEach(code => {
    r.loop.saved('src/A.java'); r.clock.tick(500);
    var before = r.children.length;
    r.loop.childDone(code, [ 'the swap timed out' ]);
    r.loop.saved('src/A.java'); r.clock.tick(500);
    test(r.children.length === before + 1, 'exit ' + code + ' keeps watching');
  });

  var p = fakeLoop();
  p.loop.saved('deployment/x/pom.js'); p.clock.tick(600);
  test(p.children.length === 0, 'a deployment pom.js save starts no child');
  test(p.notices.length === 1 && p.notices[0].message === 'restart needed (pom.js or a journal changed)' && p.notices[0].kind === 'restart', 'it writes the restart notice');
  test(last(p.states).restartNeeded === true, 'and state says restart needed');
  var j = fakeLoop();
  j.loop.saved('src/x/data.jrl'); j.clock.tick(600);
  test(j.children.length === 0 && j.notices.length === 1 && j.notices[0].kind === 'restart', 'a .jrl save needs a restart too');
  var sp = fakeLoop();
  sp.loop.saved('src/x/pom.js'); sp.clock.tick(600);
  test(sp.children.length === 1 && sp.notices.length === 0 && ! sp.children[0].FOAM_JAVA_ONLY, 'a source pom.js save runs a full swap build and writes no notice');
}

function swapNow() {
  console.log('swap now (r, or --swap from an agent)');
  var r = fakeLoop();
  r.loop.saved('src/A.java');
  r.loop.ask('swap');
  test(r.children.length === 1, 'swap now does not wait for the quiet period');
  r.clock.tick(600);
  test(r.children.length === 1, 'and the pending save is not built a second time');
  r.loop.ask('swap');
  test(r.children.length === 1, 'swap now during a child waits for it');
  r.loop.childDone(0, [ 'swapped 1 classes in 2.0 s' ]);
  test(r.children.length === 2, 'then runs once');
}

function javaOnly() {
  console.log('Java-only saves skip the model step');
  var r = fakeLoop();
  var only = () => r.children[r.children.length - 1].FOAM_JAVA_ONLY === '1';
  r.loop.saved('src/A.java'); r.clock.tick(500);
  test(! only(), 'the first build after start is full: the loop has not seen what changed before it');
  r.loop.childDone(0, [ 'swapped 1 classes in 8.0 s' ]);
  r.loop.saved('src/A.java'); r.clock.tick(500);
  test(only(), 'after a full build, a save of only .java files is Java only');
  r.loop.childDone(0, [ 'swapped 1 classes in 3.0 s' ]);
  r.loop.saved('src/m/Issue.js'); r.clock.tick(500);
  test(! only(), 'a .js save makes the next build full');
  r.loop.childDone(1, [ 'ERROR: x' ]);
  r.loop.saved('src/A.java'); r.clock.tick(500);
  test(! only(), 'a full build that failed leaves the next one full: its generated Java may be half written');
  r.loop.saved('src/m/Issue.js');
  r.loop.childDone(0, [ 'swapped 1 classes in 8.0 s' ]);
  r.clock.tick(500);
  test(! only(), 'a .js save during a full build makes the next one full too');
  r.loop.childDone(0, [ 'swapped 1 classes in 8.0 s' ]);
  r.loop.ask('swap');
  test(only(), 'swap now with nothing new is Java only');
  r.loop.childDone(0, [ 'nothing to swap' ]);
  r.loop.saved('src/m/Issue.js'); r.clock.tick(500);
  r.loop.childDone(0, [ 'x' ]);
  r.loop.saved('deployment/pom.js');
  r.loop.ask('restart');
  r.loop.restarted(false);
  r.loop.saved('src/A.java'); r.clock.tick(500);
  test(! only(), 'after a failed restart the next build is full');
  r.loop.childDone(0, [ 'x' ]);
  r.loop.saved('src/m/Issue.js');
  r.loop.ask('restart');
  r.loop.restarted(true);
  r.loop.saved('src/A.java'); r.clock.tick(500);
  test(only(), 'after a restart that worked (a full build), a .java save is Java only');
}

function restarting() {
  console.log('restart (R, or hotRestart)');
  var r = fakeLoop();
  r.loop.saved('src/A.java'); r.clock.tick(500);
  r.loop.ask('restart');
  test(! r.restarts, 'R during a child waits for it');
  r.loop.saved('src/B.java');
  r.loop.childDone(0, [ 'swapped 1 classes in 2.0 s' ]);
  test(r.restarts === 1 && r.children.length === 1, 'then restarts, and drops the pending swap: the restart builds everything');
  r.loop.ask('restart');
  test(r.restarts === 1, 'a second R during the restart does nothing');
  r.loop.saved('src/C.java'); r.clock.tick(500);
  test(r.children.length === 1, 'a save during the restart starts no child yet');
  r.loop.restarted(true);
  test(r.children.length === 2, 'it is built once the restart is done');
  test(r.notices.some(n => n.clears) && last(r.states).restartNeeded === false && last(r.states).line === 'restarted', 'a restart that worked clears the banner and the state');
  var f = fakeLoop();
  f.loop.saved('deployment/pom.js');
  f.loop.ask('restart');
  var before = f.notices.length;
  f.loop.restarted(false);
  test(! f.notices.some(n => n.clears) && last(f.states).restartNeeded === true, 'a failed restart keeps restart needed');
  test(f.notices.length === before, 'and writes no notice: CORE is down, so no page would read it, and the next start empties the folder');
}

function ending() {
  console.log('the end');
  var r = fakeLoop();
  r.loop.saved('src/A.java');
  r.loop.serverExited(1);
  r.clock.tick(600);
  test(r.children.length === 0, 'after the server exits, saves start nothing');
  test(r.logs.some(l => /the server stopped \(exit 1\)/.test(l)), 'the terminal says the server stopped');
}

// ---- the watch process: the server child, the file watch, the keys, restart; every process and the clock faked

function fakeProc(pid) {
  var p = new EventEmitter();
  p.pid = pid;
  p.stdout = new EventEmitter();
  p.stderr = new EventEmitter();
  return p;
}

// A watch with fakes for every process, a real temp build folder, and recorders.
function fakeWatch(envExtra, over) {
  var { watch } = require(loopFile);
  var dir = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'hotswap-watch-'));
  var w = { dir: dir, clock: fakeClock(), spawned: [], kills: [], out: [], exits: [], signals: {}, raw: [], nextPid: 100 };
  w.config = { root: '/proj', buildDir: dir, buildJs: '/foam3/tools/build.js', childArgs: [ '-T+HotSwap', '-Nx' ], codes: CODES, corePidFile: path_.join(dir, 'core.pid') };
  w.stdin = Object.assign(new EventEmitter(), { isTTY: true, setRawMode: on => w.raw.push(on), resume: () => {}, setEncoding: () => {} });
  w.notices = path_.join(dir, 'swap', 'notices');
  fs_.mkdirSync(w.notices, { recursive: true });
  fs_.mkdirSync(path_.join(dir, 'swap', 'ask'), { recursive: true });
  fs_.writeFileSync(path_.join(dir, 'swap', 'ask', 'old.swap'), '');
  w.config.port = '8300';
  // An agent's request: the file, then the event the folder watch would raise.
  w.request = (id, word) => { fs_.writeFileSync(path_.join(dir, 'swap', 'ask', id + '.' + word), ''); w.onAsk(id + '.' + word); };
  w.answer = id => { var f = path_.join(dir, 'swap', 'ask', id + '.answer'); return fs_.existsSync(f) ? JSON.parse(fs_.readFileSync(f, 'utf8')) : null; };
  fs_.writeFileSync(path_.join(w.notices, 'old-1'), 'restart needed (from a dead server)\n');
  w.press = k => w.stdin.emit('data', k);
  w.server = () => w.spawned.filter(s => s.file === 'java').pop();
  w.children = () => w.spawned.filter(s => s.file === process.execPath);
  w.watch = watch(Object.assign({
    config: w.config,
    command: [ 'java', '-XX:+AllowEnhancedClassRedefinition', '-cp', 'build/classes', 'my.Main', 'x' ],
    env: Object.assign({ PATH: '/bin', JAVA_TOOL_OPTIONS: '-Dhttp.port=8080' }, envExtra),
    spawn: (file, args, opts) => { var p = fakeProc(w.nextPid++); w.spawned.push({ file: file, args: args, opts: opts, proc: p }); return p; },
    watchFiles: (root, cb) => { w.root = root; w.save = cb; },
    watchDir:   (dir, cb) => { w.askDir = dir; w.onAsk = cb; },
    stdin: w.stdin,
    log: m => w.out.push(m),
    clock: w.clock,
    kill: (pid, sig) => w.kills.push([ pid, sig ]),
    exit: c => w.exits.push(c),
    onSignal: (name, fn) => { w.signals[name] = fn; }
  }, over || {}));
  return w;
}

function files(dir) { return fs_.existsSync(dir) ? fs_.readdirSync(dir).sort() : []; }

function watchStart() {
  console.log('watch: start');
  var w = fakeWatch();
  test(files(w.notices).length === 0, 'start empties the notice folder: a notice from a dead server is never shown late');
  var s = w.server();
  test(s && s.args[0] === '-XX:+AllowEnhancedClassRedefinition' && s.args[s.args.length - 1] === 'x', 'the server runs the start-core command line, no shell');
  test(s && s.opts.stdio[0] === 'ignore' && ! s.opts.detached, 'the server gets no stdin (the keys are the loop\'s) and stays in this process group');
  test(s && s.opts.env.JAVA_TOOL_OPTIONS === '-Dhttp.port=8080', 'the server gets the build\'s JAVA_TOOL_OPTIONS');
  test(fs_.readFileSync(w.config.corePidFile, 'utf8') === String(s.proc.pid), 'its pid goes in the CORE pid file, so a later build\'s stop-core frees the port');
  test(w.out.includes('watching: save a file to reload; r swap, R restart, q quit'), 'it says it is watching, with the keys');
  test(w.raw[0] === true && w.root === '/proj', 'keys are read raw, and the project root is watched');
  return w;
}

function watchSwap() {
  console.log('watch: a save swaps');
  var w = fakeWatch();
  w.save('src/X.java'); w.clock.tick(500);
  var c = w.children()[0];
  test(c && c.args.join(' ') === '/foam3/tools/build.js -T+HotSwap -Nx --swap' && c.opts.cwd === '/proj', 'a save runs one --swap build with the same flags, in the project root');
  test(c && c.opts.env.FOAM_SWAP_HERE === '1' && c.opts.env.JAVA_TOOL_OPTIONS === undefined, 'the child builds here and does not get the server\'s JAVA_TOOL_OPTIONS');
  test(c && c.opts.stdio[0] === 'ignore', 'the child gets no stdin');
  c.proc.stdout.emit('data', 'building\nrestart needed (new or removed fields or meth');
  c.proc.stdout.emit('data', 'ods in Issue)\n');
  // Record renames: the notice must appear whole (written as .tmp, then renamed), or the server could read half.
  var renames = [], rename = fs_.renameSync;
  fs_.renameSync = (a, b) => { renames.push([ a, b ]); return rename(a, b); };
  try { c.proc.emit('close', 2); } finally { fs_.renameSync = rename; }
  var n = files(w.notices);
  test(n.length === 1 && ! /\.tmp$/.test(n[0]), 'a refused swap leaves one notice file, never a .tmp');
  test(renames.some(r => r[1] === path_.join(w.notices, n[0]) && r[0] === r[1] + '.tmp'), 'and that file arrived by a rename from <name>.tmp');
  var text = n[0] ? fs_.readFileSync(path_.join(w.notices, n[0]), 'utf8').split('\n') : [];
  test(text[0] === 'restart needed (new or removed fields or methods in Issue)' && text[1] === './build.sh -T+HotSwap hotRestart', 'the notice has the reason on line 1 and the command on line 2');
  test(text[2] === 'restart' && text[3] === '', 'and the kind on line 3');
  test(/restart needed: yes/.test(fs_.readFileSync(path_.join(w.dir, 'swap', 'state'), 'utf8')), 'the state file says restart needed');
  var w2 = fakeWatch();
  w2.save('src/X.java'); w2.clock.tick(500);
  w2.press('r');
  test(w2.children().length === 1, 'r during a child waits for it');
  w2.children()[0].proc.emit('close', 0);
  test(w2.children().length === 2, 'then swaps once');
  var w3 = fakeWatch();
  w3.save('src/X.java'); w3.clock.tick(500);
  w3.children()[0].proc.stdout.emit('data', 'compiling\n/proj/src/x/StringUtil.java:26: error: \';\' expected\n');
  w3.children()[0].proc.emit('close', 1);
  var en = files(w3.notices);
  var et = en.length ? fs_.readFileSync(path_.join(w3.notices, en[0]), 'utf8').split('\n') : [];
  test(en.length === 1 && et[0] === 'build failed, nothing swapped: src/x/StringUtil.java:26: error: \';\' expected' && et[1] === '' && et[2] === 'error', 'a failed build leaves an error notice: message, no command, kind error');
}

function watchQuit() {
  console.log('watch: quit');
  [ [ 'q', w => w.press('q') ], [ 'Ctrl-C in raw mode', w => w.press('\u0003') ], [ 'SIGINT', w => w.signals.SIGINT() ], [ 'SIGTERM', w => w.signals.SIGTERM() ] ].forEach(([ how, act ]) => {
    var w = fakeWatch();
    w.save('src/X.java'); w.clock.tick(500);
    var child = w.children()[0], server = w.server();
    act(w);
    test(w.kills.some(k => k[0] === server.proc.pid && k[1] === 'SIGTERM'), how + ': the server is stopped');
    test(w.kills.some(k => k[0] === child.proc.pid), how + ': the running child is stopped');
    test(w.exits.length === 0, how + ': the loop waits for the server to exit');
    server.proc.emit('exit', 143);
    test(w.exits[0] === 0 && w.raw[w.raw.length - 1] === false, how + ': then exits 0 and gives the terminal back');
  });
  var slow = fakeWatch();
  slow.press('q');
  slow.clock.tick(10000);
  test(slow.kills.some(k => k[0] === slow.server().proc.pid && k[1] === 'SIGKILL'), 'a server that does not stop in 10 s is killed');
  var died = fakeWatch();
  died.server().proc.emit('exit', 1);
  test(died.exits[0] === 1 && died.out.some(l => /the server stopped \(exit 1\)/.test(l)), 'a server that exits by itself ends the watch with its code');
  test(! fs_.existsSync(died.config.corePidFile), 'and its pid file is gone: a later stop-core must never kill -9 a pid the OS gave to another process');
}

function watchRestart() {
  console.log('watch: R restarts');
  var w = fakeWatch();
  var old = w.server();
  w.press('R');
  test(w.kills.some(k => k[0] === old.proc.pid && k[1] === 'SIGTERM'), 'R stops the server');
  fs_.writeFileSync(path_.join(w.notices, 'late-1'), 'restart needed (x)\n');
  old.proc.emit('exit', 143);
  test(w.exits.length === 0, 'the server exiting for R does not end the watch');
  var b = w.children()[0];
  test(b && b.args.join(' ') === '/foam3/tools/build.js -T+HotSwap -Nx' && b.opts.env.FOAM_HAND_BACK, 'then runs the normal build (no --swap) with FOAM_HAND_BACK');
  fs_.writeFileSync(b.opts.env.FOAM_HAND_BACK, JSON.stringify({ command: [ 'java', '-new', 'my.Main' ], javaToolOptions: '-Dhttp.port=9090' }));
  b.proc.emit('close', 0);
  var s = w.server();
  test(s !== old && s.args.join(' ') === '-new my.Main' && s.opts.env.JAVA_TOOL_OPTIONS === '-Dhttp.port=9090', 'and starts CORE with the command line that build handed back');
  test(fs_.readFileSync(w.config.corePidFile, 'utf8') === String(s.proc.pid), 'the pid file names the new server');
  var n = files(w.notices);
  test(n.length === 1 && /^clear-/.test(n[0]) && fs_.readFileSync(path_.join(w.notices, n[0]), 'utf8') === '', 'old notices are gone and one clear notice removes the banner');
  test(/restart needed: no/.test(fs_.readFileSync(path_.join(w.dir, 'swap', 'state'), 'utf8')), 'the state file says no restart needed');

  var f = fakeWatch();
  f.press('R');
  f.server().proc.emit('exit', 143);
  f.children()[0].proc.emit('close', 1);
  test(f.spawned.filter(x => x.file === 'java').length === 1 && f.out.some(l => /restart failed.*press R/.test(l)), 'a failed R build says so and starts no server');
  test(f.exits.length === 0, 'and keeps watching, so R can be pressed again');
  test(files(f.notices).length === 0, 'a failed R build leaves no notice behind');
}

function quitDuringRestart() {
  console.log('watch: q while R stops the server');
  var w = fakeWatch();
  var old = w.server();
  w.press('R');
  w.press('q');
  test(w.exits.length === 0, 'q during R\'s stop waits for the server to stop, does not exit at once');
  w.clock.tick(10000);
  test(w.kills.some(k => k[0] === old.proc.pid && k[1] === 'SIGKILL'), 'a server that will not stop gets SIGKILL after 10 s, as for q alone');
  old.proc.emit('exit', 137);
  test(w.exits[0] === 0 && w.children().length === 0, 'then the loop exits 0 and the R build never starts');
}

function startOrder() {
  console.log('watch: the file watch starts before the server');
  var w = fakeWatch({}, { watchFiles: () => { throw new Error('recursive watch is not supported on this platform'); } });
  test(w.spawned.filter(x => x.file === 'java').length === 0, 'a file watch that cannot start leaves no server running');
  test(w.exits[0] === 1 && w.out.some(l => /cannot watch.*recursive watch is not supported/.test(l)), 'and the loop says why and exits 1: ' + w.out.join(' | ').slice(0, 120));
}

function heartbeat() {
  console.log('watch: the loop pid file stays fresh');
  var { loopIsLive } = require(loopFile);
  var w = fakeWatch();
  var pidFile = path_.join(w.dir, 'swap', 'loop.pid');
  var old = new Date(Date.now() - 60000);
  fs_.utimesSync(pidFile, old, old);
  test(! loopIsLive(w.dir), 'a live pid in a pid file not touched for a minute is not the loop (the OS reused the pid)');
  w.clock.tick(2000);
  test(loopIsLive(w.dir), 'the loop touches its pid file every 2 s, so it reads as live again');
}

function requests() {
  console.log('requests from foam3 commands (build/swap/ask/)');
  var w = fakeWatch();
  var askDir = path_.join(w.dir, 'swap', 'ask');
  test(fs_.readFileSync(path_.join(w.dir, 'swap', 'loop.pid'), 'utf8') === String(process.pid), 'the loop writes its pid, so commands can tell it runs');
  test(files(askDir).length === 0 && w.askDir === askDir, 'start empties the ask folder and watches it');
  w.request('a1', 'swap');
  test(w.children().length === 1 && files(askDir).length === 0, 'a swap request starts a child and its file is taken');
  w.request('a2', 'swap');
  w.children()[0].proc.stdout.emit('data', 'ERROR: X.java:1: oops\n');
  w.children()[0].proc.emit('close', 1);
  var a1 = w.answer('a1');
  test(a1 && a1.code === 1 && a1.lines.includes('ERROR: X.java:1: oops'), 'it is answered with that child\'s exit code and output');
  test(w.answer('a2') === null && w.children().length === 2, 'a request that came during a child waits for the next one');
  w.children()[1].proc.emit('close', 0);
  test(w.answer('a2') && w.answer('a2').code === 0, 'and is answered by it');

  w.request('s1', 'swap');
  w.request('s2', 'swap');
  w.request('b1', 'restart');
  w.request('page-1', 'restart');
  w.children()[2].proc.emit('close', 0);
  test(w.answer('s1') && w.answer('s2') === null, 'a swap asked during a child, then a restart: the child answers the first, the second waits for the restart');
  w.server().proc.emit('exit', 143);
  var b = w.children()[3];
  fs_.writeFileSync(b.opts.env.FOAM_HAND_BACK, JSON.stringify({ command: [ 'java', 'my.Main' ], javaToolOptions: '' }));
  b.proc.emit('close', 0);
  var b1 = w.answer('b1');
  test(b1 && b1.code === 0 && b1.port === '8300', 'a restart request is answered once CORE is started again, with the port to wait on');
  test(w.answer('page-1') === null, 'a page\'s ask (Restart server) gets no answer file: nobody reads it');
  var s2 = w.answer('s2');
  test(s2 && s2.code === 0 && /restarted/.test(s2.lines.join(' ')), 'the swap the restart covered is answered by it, not left to time out: ' + JSON.stringify(s2));

  w.onAsk('notes.txt');
  w.onAsk('gone.swap');
  test(w.children().length === 4, 'other files and requests already taken are ignored');

  w.request('c1', 'quit');
  test(w.answer('c1') === null, 'a quit request waits for the server to stop');
  w.server().proc.emit('exit', 143);
  test(w.answer('c1') && w.answer('c1').code === 0 && w.exits[0] === 0, 'then is answered and the loop exits 0');
  test(! fs_.existsSync(path_.join(w.dir, 'swap', 'loop.pid')), 'the loop removes its pid file when it ends');
}

function asking() {
  console.log('askLoop: how a command asks');
  var { askLoop, loopIsLive } = require(loopFile);
  var dir = fs_.mkdtempSync(path_.join(os_.tmpdir(), 'hotswap-ask-'));
  var pidFile = path_.join(dir, 'swap', 'loop.pid'), askDir = path_.join(dir, 'swap', 'ask');
  test(askLoop(dir, 'swap').noLoop === true && ! loopIsLive(dir), 'no pid file: no loop');
  fs_.mkdirSync(askDir, { recursive: true });
  fs_.writeFileSync(pidFile, '99999999');
  test(askLoop(dir, 'swap').noLoop === true, 'a pid that is no process: no loop (a loop killed with -9)');
  fs_.writeFileSync(pidFile, String(process.pid));
  // The fake loop answers from inside the wait.
  var seen;
  var answered = askLoop(dir, 'swap', { sleep: () => {
    var req = files(askDir).find(f => /\.swap$/.test(f));
    if ( ! req ) return;
    seen = req;
    fs_.rmSync(path_.join(askDir, req));
    fs_.writeFileSync(path_.join(askDir, req.replace(/\.swap$/, '.answer')), JSON.stringify({ code: 2, lines: [ 'restart needed (x)' ] }));
  } });
  test(/^[\w-]+\.swap$/.test(seen || '') && answered.code === 2 && answered.lines[0] === 'restart needed (x)', 'a live loop is asked with a request file and its answer is returned');
  test(files(askDir).length === 0, 'the answer file is removed once read');
  var died = askLoop(dir, 'swap', { sleep: () => fs_.writeFileSync(pidFile, '99999999') });
  test(died.noLoop === true, 'a loop that dies while asked: no loop, no hang');
  fs_.writeFileSync(pidFile, String(process.pid));
  var late = askLoop(dir, 'swap', { timeoutMs: 400, sleep: () => {} });
  test(late.timedOut === true, 'no answer in time: timed out, no hang');
  fs_.rmSync(dir, { recursive: true, force: true });
}

function handBack() {
  console.log('hand back');
  var { main } = require(loopFile);
  var f = path_.join(os_.tmpdir(), 'hotswap-hb-' + process.pid + '.json');
  main([ '--hand-back', 'java', '-a', 'my.Main' ], { FOAM_HAND_BACK: f, JAVA_TOOL_OPTIONS: '-Dx=1' });
  var j = JSON.parse(fs_.readFileSync(f, 'utf8'));
  test(j.command.join(' ') === 'java -a my.Main' && j.javaToolOptions === '-Dx=1', 'the R build hands back its CORE command line and JAVA_TOOL_OPTIONS');
  fs_.rmSync(f, { force: true });
}

function last(a) { return a[a.length - 1] || {}; }

function main() {
  kinds();
  debounce();
  results();
  swapNow();
  javaOnly();
  restarting();
  ending();
  watchStart();
  watchSwap();
  watchQuit();
  watchRestart();
  requests();
  quitDuringRestart();
  startOrder();
  heartbeat();
  asking();
  handBack();
  console.log('\n' + passes + ' passed, ' + failures + ' failed');
  process.exitCode = failures ? 1 : 0;
}

if ( require.main === module ) {
  try { main(); } catch (e) { console.log('  FAIL crashed: ' + e.message); process.exitCode = 1; }
}
