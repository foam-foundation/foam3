/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// The models of the tests of FoamUI. tools/SwiftMaker.js reads this and writes
// FarmModel/. After a change, in foam3's folder:
// node tools/build.js -TSwift --poms:pom,swift/FoamKit/Tests/models/pom --swift-config:swift/FoamKit/Tests/models.js --swift
const M = 'com.example.farm.';

module.exports = {
  folder: 'FarmModel',

  models: [
    M + 'Barn',
    M + 'Sign',
    M + 'Gate',
    M + 'Fence',
    M + 'Post',
    M + 'Visit',
    M + 'VisitSignJunction',
    M + 'Horse',
    M + 'Bill',
    { id: 'foam.lang.Currency', only: [ 'id', 'name', 'precision', 'symbol' ] },
    {
      id: 'foam.core.auth.User',
      only: [ 'id', 'userName', 'firstName', 'lastName', 'email' ]
    }
  ],

  daos: [
    { name: 'barnDAO', of: M + 'Barn' },
    { name: 'signDAO', of: M + 'Sign' },
    { name: 'gateDAO', of: M + 'Gate' },
    { name: 'fenceDAO', of: M + 'Fence' },
    { name: 'postDAO', of: M + 'Post' },
    { name: 'visitDAO', of: M + 'Visit' },
    { name: 'visitSignJunctionDAO', of: M + 'VisitSignJunction' },
    { name: 'horseDAO', of: M + 'Horse' },
    { name: 'billDAO', of: M + 'Bill' },
    { name: 'currencyDAO', of: 'foam.lang.Currency' },
    { name: 'userDAO', of: 'foam.core.auth.User' }
  ],

  services: [],
  themes: [],
  colors: []
};
