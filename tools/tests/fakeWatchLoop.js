/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// A stand-in for a running --watch loop, for testHotSwap.js: it answers each request file in <buildDir>/swap/ask/
// with the answer given for its word, and (with a port) answers HTTP like a started server.
// Usage: node fakeWatchLoop.js <buildDir> '<{"swap": {...}, "restart": {...}, "quit": {...}}>' [port]

var fs_   = require('fs');
var path_ = require('path');
var http_ = require('http');

var [ buildDir, answersJson, port ] = process.argv.slice(2);
var answers = JSON.parse(answersJson);
var dir = path_.join(buildDir, 'swap', 'ask');
fs_.mkdirSync(dir, { recursive: true });

if ( port ) http_.createServer((req, res) => res.end('ok')).listen(Number(port), '127.0.0.1');

var pidFile = path_.join(buildDir, 'swap', 'loop.pid');
setInterval(() => {
  // Like the real loop's heartbeat: a pid file older than 15 s reads as a dead loop.
  if ( fs_.existsSync(pidFile) ) { var t = new Date(); fs_.utimesSync(pidFile, t, t); }
  fs_.readdirSync(dir).forEach(f => {
    var m = /^([\w-]+)\.(swap|restart|quit)$/.exec(f);
    if ( ! m ) return;
    fs_.rmSync(path_.join(dir, f));
    fs_.writeFileSync(path_.join(dir, m[1] + '.answer'), JSON.stringify(answers[m[2]]));
  });
}, 50);
