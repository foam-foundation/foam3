/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// The models of foam3 that the screens of FoamUI read themselves, each with
// the properties that a phone uses. tools/SwiftMaker.js reads this and writes
// Sources/FoamUI/Model. After a change, in foam3's folder:
// node tools/build.js -TSwift --poms:pom --swift-config:swift/FoamKit/models.js --swift
module.exports = {
  folder: 'Sources/FoamUI/Model',
  access: 'internal',

  models: [
    { id: 'foam.lang.Currency', only: [ 'id', 'precision', 'symbol' ] }
  ]
};
