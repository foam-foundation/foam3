/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// node --test tools/swift/SwiftMaker.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadFoam } = require('./testFoam');
const maker = require('../SwiftMaker');

loadFoam();
foam.CLASS({
  package: 'test.maker',
  name: 'Gate',
  properties: [ { class: 'String', name: 'id' } ]
});

test('a config file needs no `refine`', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'swift-')),
        config = path.join(folder, 'app.js');
  fs.writeFileSync(
    config,
    `module.exports = { folder: 'Model', models: [ 'test.maker.Gate' ], daos: [ { name: 'gateDAO', of: 'test.maker.Gate' } ], services: [], themes: [], colors: [] };`
  );
  globalThis.X = { swiftConfig: config, swiftCheck: false };
  maker.end.call({ log() {}, error(message) { throw new Error(message); } });
  assert.match(
    fs.readFileSync(path.join(folder, 'Model/Gate.swift'), 'utf8'),
    /struct Gate: FObject/
  );
});
