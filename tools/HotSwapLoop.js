/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// The decisions of the watch mode (./build.sh -T+HotSwap --watch): which saves count, when to start a --swap
// build, and what to say after it. It runs no process and touches no file: the caller hands in the clock, how to
// start a child build and how to write a notice and the state. tools/HotSwapTooling.js hands in the real ones;
// tools/tests/testHotSwapLoop.js hands in fakes.

const fs_    = require('fs');
const path_  = require('path');
const child_ = require('child_process');

// Saves inside a burst (an editor writing several files, a git checkout) wait for this much quiet.
const QUIET_MS = 500;

// What a person or an agent runs when a restart is needed; R in the watch terminal does the same.
const RESTART_COMMAND = './build.sh -T+HotSwap hotRestart';
const RESTART_HINT    = `press R or run ${RESTART_COMMAND}`;

// The folders SourceWatcher skips too: build output, packages, and any folder that starts with a dot.
const SKIPPED = /(^|\/)(build|node_modules|\.[^/]+)\//;

// 'swap' for a file a --swap build can carry into the server, 'restart' for one only a restart loads, null for
// the rest. A view-only .js still swaps: fast Java writes no Java for it, and the line says "nothing to swap".
// A source pom.js only lists files (new classes load from disk on first use); one under deployment/ lists journals,
// and one that declares javaDependencies changes the server's classpath, as does one whose save takes them out:
// jars maps each pom.js read to whether it declared them (the loop keeps one; a pom not read yet since the watch
// started has no earlier text to compare).
function kindOf(file, root = '', jars = new Map()) {
  const f = file.split(path_.sep).join('/');
  if ( SKIPPED.test(f) ) return null;
  if ( /(^|\/)deployment\/(.*\/)?pom\.js$/.test(f) || f.endsWith('.jrl') ) return 'restart';
  if ( /(^|\/)pom\.js$/.test(f) ) {
    const had = jars.get(f);
    jars.set(f, readText(path_.join(root, file)).includes('javaDependencies'));
    if ( had || jars.get(f) ) return 'restart';
  }
  if ( f.endsWith('.js') || f.endsWith('.java') ) return 'swap';
  return null;
}

// codes: the build's exit codes, { BUILD_FAILED, REFUSED } (HotSwapTooling's OUTCOMES).
// startChild(env) starts one `./build.sh <flags> --swap` with these extra env settings; the caller calls
// childDone(code, outputLines) when it ends. The loop never has two children at once.
// restartServer() stops CORE, builds and starts it again; the caller calls restarted(ok) when it is done.
// root: the project folder, where a saved pom.js is read and what is cut off the front of the paths in an error notice.
function createLoop({ clock, codes, root = '', startChild, restartServer, writeNotice, writeState, log }) {
  let timer = null, running = false, again = false, stopped = false, restartNeeded = false, restartReason = '';
  // Whether each pom.js saved so far declared javaDependencies (kindOf).
  const pomJars = new Map();
  // failed: the page shows an error from the last build, so the next good build says so even with nothing to swap.
  let restarting = false, restartAfterChild = false, failed = false;
  // A save that is not .java may change models. The generated Java is current when the last full build that
  // worked started after the last such save; then a build of .java saves can skip the model step. -1: the loop
  // has not seen what changed before it started.
  let modelEdits = 0, builtEdits = -1, child = null;

  function startNow() {
    clock.clearTimeout(timer);
    timer = null;
    if ( stopped ) return;
    // A save during a child or a restart is built once after it: the build that runs may have read the file before.
    if ( running || restarting ) { again = true; return; }
    running = true;
    child = { full: builtEdits !== modelEdits, edits: modelEdits };
    // The child sees this loop's pid file: FOAM_SWAP_HERE keeps it from asking the loop to swap for it.
    startChild(Object.assign({ FOAM_SWAP_HERE: '1' }, child.full ? {} : { FOAM_JAVA_ONLY: '1' }));
  }

  // The first error of a build, short and without the project folder, for a banner: javac's
  // "X.java:26: error: ...", or node's "X.js:184" line and the "SyntaxError: ..." under it
  // (foam_node's "Error Loading: <pom>" lines come first and say nothing).
  function firstError(lines) {
    const js   = lines.findIndex(l => /^[A-Z]\w*Error: /.test(l));
    const at   = lines.slice(0, Math.max(js, 0)).reverse().find(l => /\.js:\d+$/.test(l));
    const line = lines.find(l => /: error: /.test(l)) ||
      ( js >= 0 && ( at ? at + ': ' : '' ) + lines[js] ) ||
      lines.find(l => /\berror\b/i.test(l)) || lines[lines.length - 1] || '';
    return ( root ? line.split(root + path_.sep).join('') : line ).slice(0, 200);
  }

  function needRestart(reason) {
    restartNeeded = true;
    restartReason = reason;
    log(`${reason}: ${RESTART_HINT}`);
    writeNotice({ message: reason, command: RESTART_COMMAND, kind: 'restart' });
    writeState({ line: reason, restartNeeded });
  }

  function restartNow() {
    restarting = true;
    child = { full: true, edits: modelEdits };
    clock.clearTimeout(timer);
    // The restart builds everything, so saves before it need no swap of their own.
    again = false;
    restartServer();
  }

  return {
    saved(file) {
      if ( stopped ) return;
      const kind = kindOf(file, root, pomJars);
      if ( kind && ! file.endsWith('.java') ) modelEdits++;
      if ( kind === 'restart' ) needRestart('restart needed (pom.js or a journal changed)');
      if ( kind !== 'swap' ) return;
      clock.clearTimeout(timer);
      timer = clock.setTimeout(startNow, QUIET_MS);
    },

    // A request from a key or a command. 'swap' builds now, without the quiet period; 'restart' waits for a
    // running child, then restarts.
    ask(word) {
      if ( stopped ) return;
      if ( word === 'swap' ) startNow();
      if ( word === 'restart' && ! restarting ) {
        if ( running ) restartAfterChild = true;
        else restartNow();
      }
    },

    // A failed restart writes no notice: CORE is down, so no page reads one, and the next start empties the folder.
    // The terminal says why; a page waiting for the restart says the server did not come back.
    restarted(ok) {
      restarting = false;
      if ( ok ) {
        builtEdits = child.edits;
        restartNeeded = false;
        writeNotice({ clears: true });
        writeState({ line: 'restarted', restartNeeded });
      }
      if ( again ) { again = false; startNow(); }
    },

    childDone(code, output) {
      running = false;
      // A full build that failed may leave its generated Java half written.
      if ( child.full && code !== codes.BUILD_FAILED ) builtEdits = child.edits;
      const lines = output.map(plain).filter(l => l);
      // A refused swap exits 2; a shape change is built but not live and exits 0: both say "restart needed".
      const restart = lines.find(l => l.startsWith('restart needed'));
      if ( code === codes.REFUSED || restart ) {
        needRestart(restart ? restart.replace(/\):.*$/, ')') : 'restart needed');
      } else {
        const line = code === codes.BUILD_FAILED ?
          `build failed, nothing swapped: ${firstError(lines)}` :
          [ ...lines ].reverse().find(l => RESULT.test(l)) || lines[lines.length - 1] || '';
        if ( code === 0 ) {
          // An error from an earlier build replaced the banner: say again what is still true. An info replaces
          // that error, so a good build after a failed one sends one even with nothing to swap. A restart banner
          // still in place is not sent again: one the person closed stays closed.
          if ( restartNeeded && failed ) writeNotice({ message: restartReason, command: RESTART_COMMAND, kind: 'restart' });
          else if ( /^swapped\b/.test(line) || failed ) writeNotice({ message: line, command: '', kind: 'info' });
          failed = false;
        } else {
          // A failed build, or a swap that could not attach, failed in its helper or timed out: nothing changed.
          if ( code === codes.BUILD_FAILED ) log(line);
          writeNotice({ message: line, command: '', kind: 'error' });
          failed = true;
        }
        // A swap after a refused one does not clear restartNeeded: the server still runs the old shape.
        writeState({ line, restartNeeded });
      }
      if ( restartAfterChild ) { restartAfterChild = false; restartNow(); }
      else if ( again ) { again = false; startNow(); }
    },

    serverExited(code) {
      stopped = true;
      clock.clearTimeout(timer);
      log(`the server stopped (exit ${code}): the watch has ended`);
    }
  };
}

// ---- the watch process: CORE as a child, the file watch, the keys, restart. Every process, file watch and timer
// comes in as an argument, so tests hand in fakes; main() hands in the real ones.

// The loop stops CORE with SIGTERM and kills it if it has not exited after this long.
const STOP_WAIT_MS = 10000;
const KEYS_LINE = 'watching: save a file to reload; r swap, R restart, q quit';

// Writes a file whole: a reader (the server's notice watcher, swapStatus) never sees half of it.
function writeWhole(file, text) {
  fs_.mkdirSync(path_.dirname(file), { recursive: true });
  fs_.writeFileSync(file + '.tmp', text);
  fs_.renameSync(file + '.tmp', file);
}

function readText(file) {
  try { return fs_.readFileSync(file, 'utf8'); } catch (e) { return ''; }
}

function emptyDir(dir) {
  fs_.rmSync(dir, { recursive: true, force: true });
  fs_.mkdirSync(dir, { recursive: true });
}

// ---- the request channel. Keys and foam3 commands ask the loop the same way: a request file
// build/swap/ask/<id>.<word> (word: swap, restart, quit), answered by <id>.answer ({ code, lines, port }).
// No network port: only someone who can write the build folder can ask.

const REQUEST = /^([\w-]+)\.(swap|restart|quit)$/;
const loopPidFile = buildDir => path_.join(buildDir, 'swap', 'loop.pid');
const askDir      = buildDir => path_.join(buildDir, 'swap', 'ask');

// The loop touches its pid file every HEARTBEAT_MS. A file older than STALE_MS was left by a loop killed with -9,
// and its pid may now belong to another process.
const HEARTBEAT_MS = 2000, STALE_MS = 15000;

// True while the loop that wrote the pid file runs: its pid is a process and the file is fresh.
function loopIsLive(buildDir) {
  let pid, age;
  try {
    pid = Number(fs_.readFileSync(loopPidFile(buildDir), 'utf8'));
    age = Date.now() - fs_.statSync(loopPidFile(buildDir)).mtimeMs;
  } catch (e) { return false; }
  if ( ! pid || age > STALE_MS ) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

const sleepMs = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

// Asks the running loop and waits: answers { code, lines, port }, { noLoop: true } when no loop runs (or it dies
// while asked), or { timedOut: true }. Synchronous, for build tasks, which end in process.exit.
function askLoop(buildDir, word, { timeoutMs = 15 * 60 * 1000, sleep = sleepMs } = {}) {
  if ( ! loopIsLive(buildDir) ) return { noLoop: true };
  const id = `${process.pid}-${Date.now()}`;
  const answer = path_.join(askDir(buildDir), `${id}.answer`);
  writeWhole(path_.join(askDir(buildDir), `${id}.${word}`), '');
  for ( let waited = 0 ; waited < timeoutMs ; waited += 200 ) {
    if ( fs_.existsSync(answer) ) {
      const a = JSON.parse(fs_.readFileSync(answer, 'utf8'));
      fs_.rmSync(answer, { force: true });
      return a;
    }
    if ( ! loopIsLive(buildDir) ) return { noLoop: true };
    sleep(200);
  }
  return { timedOut: true };
}

// { line, restartNeeded } from the loop's state file, or null before its first result.
function readState(buildDir) {
  let text;
  try { text = fs_.readFileSync(path_.join(buildDir, 'swap', 'state'), 'utf8'); } catch (e) { return null; }
  const [ line, need ] = text.split('\n');
  return { line, restartNeeded: need === 'restart needed: yes' };
}

// config: { root, buildDir, buildJs, childArgs, codes, corePidFile, port } from HotSwapTooling (FOAM_WATCH_CONFIG).
// command: the CORE command line start-core built; env: the build's environment.
function watch({ config, command, env, spawn, watchFiles, watchDir, stdin, log, clock, kill, exit, onSignal }) {
  const swapDir  = path_.join(config.buildDir, 'swap');
  const notices  = path_.join(swapDir, 'notices');
  const handBack = path_.join(swapDir, 'hand-back.json');
  // Children work out their own JVM options; the server's are not theirs.
  const childEnv = Object.assign({}, env);
  delete childEnv.JAVA_TOOL_OPTIONS;
  let server = null, stopping = null, child = null, ending = false, n = 0;
  // Requests waiting for their answer. A swap is answered by the first child that starts after it.
  const waiting = { swap: [], restart: [], quit: [] };
  let inChild = [];
  // A page asks through ServerWatchLoopService (page-<uuid>) and reads no answer: the server it asked restarts.
  const answer = (ids, a) => ids.filter(id => ! id.startsWith('page-'))
    .forEach(id => writeWhole(path_.join(askDir(config.buildDir), `${id}.answer`), JSON.stringify(a)));

  const loop = createLoop({
    clock, log, codes: config.codes, root: config.root,
    startChild:    extra => {
      inChild = waiting.swap.splice(0);
      runChild([ '--swap' ], extra, (code, lines) => {
        answer(inChild.splice(0), { code, lines });
        loop.childDone(code, lines);
      });
    },
    restartServer: () => stopServer(rebuild),
    // Line 3 is the kind: restart, error or info.
    writeNotice:   ({ message, command, kind, clears }) => writeWhole(path_.join(notices, `${clears ? 'clear' : 'notice'}-${process.pid}-${++n}`), clears ? '' : `${message}\n${command}\n${kind}\n`),
    writeState:    ({ line, restartNeeded }) => writeWhole(path_.join(swapDir, 'state'), `${line}\nrestart needed: ${restartNeeded ? 'yes' : 'no'}\n`)
  });

  // One build at a time, its output shown and kept for the loop.
  function runChild(args, extraEnv, done) {
    const lines = [];
    let rest = '';
    const take = d => {
      const parts = ( rest + d ).split('\n');
      rest = parts.pop();
      parts.forEach(l => { lines.push(l); log(l); });
    };
    child = spawn(process.execPath, [ config.buildJs, ...config.childArgs, ...args ], { cwd: config.root, stdio: [ 'ignore', 'pipe', 'pipe' ], env: Object.assign({}, childEnv, extraEnv) });
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    child.on('close', code => {
      if ( rest ) take('\n');
      child = null;
      if ( ! ending ) done(code, lines);
    });
  }

  function startServer(cmd, javaToolOptions) {
    const s = server = spawn(cmd[0], cmd.slice(1), { stdio: [ 'ignore', 'inherit', 'inherit' ], env: Object.assign({}, env, { JAVA_TOOL_OPTIONS: javaToolOptions }) });
    // A later build's stop-core frees the port even if this loop is killed.
    fs_.writeFileSync(config.corePidFile, String(s.pid));
    s.on('exit', code => {
      // A pid file left behind would make a later stop-core kill -9 whatever process the OS gives that pid next.
      try { if ( fs_.readFileSync(config.corePidFile, 'utf8') === String(s.pid) ) fs_.rmSync(config.corePidFile, { force: true }); } catch (e) { /* already gone */ }
      if ( s.stopped ) return s.stopped();
      server = null;
      loop.serverExited(code);
      end(code == null ? 1 : code);
    });
  }

  // One stop at a time. A second caller while a stop runs (q during R) replaces what follows it, so the loop ends
  // only once the server is gone and the SIGKILL timer still runs.
  function stopServer(then) {
    const s = server || stopping;
    server = null;
    if ( ! s ) return then();
    s.then = then;
    if ( s === stopping ) return;
    stopping = s;
    const timer = clock.setTimeout(() => kill(s.pid, 'SIGKILL'), STOP_WAIT_MS);
    s.stopped = () => { clock.clearTimeout(timer); stopping = null; s.then(); };
    kill(s.pid, 'SIGTERM');
  }

  // R: the normal build, which runs every start step and hands its CORE command line back instead of starting it.
  function rebuild() {
    // A swap still waiting when R starts is covered by the restart, which builds everything: answer it with R's result.
    const covered = waiting.swap.splice(0);
    emptyDir(notices);
    fs_.rmSync(handBack, { force: true });
    runChild([], { FOAM_HAND_BACK: handBack }, (code, lines) => {
      let back = null;
      try { back = JSON.parse(fs_.readFileSync(handBack, 'utf8')); } catch (e) { /* no hand back: the build failed */ }
      if ( code !== 0 || ! back ) {
        const failed = 'restart failed: the build did not start CORE (see above); fix it, then press R or run ./build.sh -T+HotSwap hotRestart';
        log(failed);
        answer(waiting.restart.splice(0).concat(covered), { code: 1, lines: lines.concat(failed) });
        return loop.restarted(false);
      }
      startServer(back.command, back.javaToolOptions);
      answer(waiting.restart.splice(0), { code: 0, lines: [ 'restarted' ], port: config.port });
      answer(covered, { code: 0, lines: [ 'restarted: the change is live' ] });
      loop.restarted(true);
    });
  }

  function end(code) {
    ending = true;
    fs_.rmSync(loopPidFile(config.buildDir), { force: true });
    answer(waiting.quit.splice(0), { code: 0, lines: [ 'the watch loop and its server stopped' ] });
    if ( child ) kill(child.pid, 'SIGTERM');
    if ( stdin.isTTY ) stdin.setRawMode(false);
    exit(code);
  }

  function quit() {
    if ( ending ) return;
    ending = true;
    if ( child ) kill(child.pid, 'SIGTERM');
    stopServer(() => end(0));
  }

  // A request file: take it, then act as the key would.
  function request(name) {
    const m = REQUEST.exec(name);
    const file = path_.join(askDir(config.buildDir), name);
    if ( ! m || ! fs_.existsSync(file) ) return;
    fs_.rmSync(file, { force: true });
    waiting[m[2]].push(m[1]);
    ( { swap: () => loop.ask('swap'), restart: () => loop.ask('restart'), quit } )[m[2]]();
  }

  emptyDir(notices);
  emptyDir(askDir(config.buildDir));
  // Watch first: a watch that cannot start (fs.watch recursive needs Node 20 on Linux) must not leave a server running.
  try {
    watchFiles(config.root, file => loop.saved(file));
  } catch (e) {
    log(`the watch loop cannot watch ${config.root}: ${e.message}`);
    return exit(1);
  }
  fs_.writeFileSync(loopPidFile(config.buildDir), String(process.pid));
  const beat = () => {
    if ( ending ) return;
    const t = new Date();
    try { fs_.utimesSync(loopPidFile(config.buildDir), t, t); } catch (e) { /* removed at the end */ }
    clock.setTimeout(beat, HEARTBEAT_MS);
  };
  clock.setTimeout(beat, HEARTBEAT_MS);
  watchDir(askDir(config.buildDir), request);
  startServer(command, env.JAVA_TOOL_OPTIONS || '');
  if ( stdin.isTTY ) stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  stdin.resume();
  // In raw mode Ctrl-C is a key (\u0003), not a signal.
  const KEYS = { r: () => loop.ask('swap'), R: () => loop.ask('restart'), q: quit, '\u0003': quit };
  stdin.on('data', d => [ ...String(d) ].forEach(k => KEYS[k] && KEYS[k]()));
  [ 'SIGINT', 'SIGTERM', 'SIGHUP' ].forEach(sig => onSignal(sig, quit));
  log(KEYS_LINE);
}

// Started by start-core through CORE_LAUNCHER (HotSwapTooling): `--watch <CORE command line>` runs the watch;
// `--hand-back <CORE command line>` (the R build) writes the command line to FOAM_HAND_BACK for the loop.
function main(argv = process.argv.slice(2), env = process.env) {
  const [ mode, ...command ] = argv;
  if ( mode === '--hand-back' ) return fs_.writeFileSync(env.FOAM_HAND_BACK, JSON.stringify({ command, javaToolOptions: env.JAVA_TOOL_OPTIONS || '' }));
  if ( mode !== '--watch' ) throw new Error('usage: HotSwapLoop.js --watch|--hand-back <CORE command line>');
  watch({
    config: JSON.parse(env.FOAM_WATCH_CONFIG), command, env,
    spawn:      child_.spawn,
    watchFiles: (root, cb) => fs_.watch(root, { recursive: true }, (event, file) => file && cb(file)),
    watchDir:   (dir, cb) => fs_.watch(dir, (event, file) => file && cb(file)),
    stdin:      process.stdin,
    log:        m => console.log(m),
    clock:      { setTimeout, clearTimeout },
    kill:       (pid, sig) => { try { process.kill(pid, sig); } catch (e) { /* already gone */ } },
    exit:       code => process.exit(code),
    onSignal:   (sig, fn) => process.on(sig, fn)
  });
}

// A build line without its colour codes and spaces.
const plain = l => l.replace(/\u001b\[[0-9;]*m/g, '').trim();
// foam3's result line of a swap.
const RESULT = /^(swapped|nothing to swap|restart needed|build failed)\b/;

module.exports = { kindOf, createLoop, watch, main, askLoop, loopIsLive, readState, QUIET_MS, RESTART_COMMAND };

if ( require.main === module ) main();
