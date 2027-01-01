/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// pmake maker: writes the Swift models, DAOs and services of an app from its
// FOAM models. It has the shape of JavaMaker.js, and neither this file nor
// tools/swift/ knows an app. What an app takes from its models is in the app's
// config file (swiftConfig).
const path_ = require('path');
const { define } = require('./swift/refinements');
const { generate, stale, update } = require('./swift/generate');

exports.description = 'generates .swift files from .js models';

exports.args = [
  {
    name: 'swiftConfig',
    description: 'the .js file with the models, DAOs, services and colors that the app takes, and the folder for the Swift files',
    factory: () => X.swiftConfig || ''
  },
  {
    class: 'Boolean',
    name: 'swiftCheck',
    description: 'write nothing, and fail when a Swift file is out of date, default: false',
    factory: () => X.swiftCheck || false
  }
];

exports.init = function() {
  this.verbose('[Swift] init');
  this.adaptOrCreateArgs(X, exports.args);
  if ( ! X.swiftConfig ) {
    this.error(
      '[Swift] No config file. Name it: node foam3/tools/build.js -TSwift --swift-config:<file.js> --swift'
    );
  }

  // the models are loaded. The flag 'swift' stays off: it loads the files of
  // src/foam/swift, which do not load
  flags.loadFiles = true;
}

exports.end = function() {
  const file = path_.resolve(X.swiftConfig), app = require(file);

  define(foam);
  if ( app.refine ) app.refine(foam);

  const folder = path_.resolve(path_.dirname(file), app.folder),
        files = generate(foam, process.cwd(), app, warning =>
          this.log('[Swift] ' + warning));
  const { old, gone } = stale(folder, files);

  if ( X.swiftCheck ) {
    if ( old.length + gone.length ) {
      this.error(
        `[Swift] out of date: ${[ ...old, ...gone ].join(', ')}. To write them, run the same command with --swift in place of --swift-check.`
      );
    }
    this.log(`[Swift] up to date: ${files.size} files.`);
    return;
  }

  update(folder, files, old, gone);
  this.log(
    `[Swift] ${files.size} files: ${old.length} written, ${gone.length} removed.`
  );
}
