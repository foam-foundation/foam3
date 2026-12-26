/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// What the demo app takes from its models. tools/SwiftMaker.js reads this and
// writes Barns/Model.
module.exports = {
  folder: 'Barns/Model',
  models: [ 'com.example.barns.Barn', 'com.example.barns.Gate' ],
  // no services.jrl names these DAOs, so the class of their rows stands here
  daos: [
    { name: 'barnDAO', of: 'com.example.barns.Barn' },
    { name: 'gateDAO', of: 'com.example.barns.Gate' }
  ],
  services: [],
  themes: [],
  colors: []
};
