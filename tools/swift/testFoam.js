/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// Loads foam3 into the Node process of a test, with no app around it: the tests
// bring their own models.
const path = require('node:path');

const root = path.resolve(__dirname, '../..');

function loadFoam() {
  require(path.join(root, 'src/foam_node.js'));
  foam.cwd = root;
  foam.flags.node = true;
  // foam3 prints notes while it loads, which would fill the report of a test
  const { log, warn } = console;
  console.log = console.warn = () => {};
  try {
    require(path.join(root, 'pom.js'));
  } finally { Object.assign(console, { log, warn }); }
  return foam;
}

module.exports = { loadFoam, root };
