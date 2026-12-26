/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

/**
   Writes the Swift files of an app from its FOAM models: models, DAOs, services and colors (doc/guides/SwiftInside.md).
   usage: node foam3/tools/build.js -Tswift --swift-config:<file.js> --swift
          node foam3/tools/build.js -Tswift --swift-config:<file.js> --swift-check
*/
foam.POM({
  name: 'swift',

  options: {
    swiftConfig: [
      '',
      'swift-config',
      'SWIFT_CONFIG',
      'The app\'s config file: what the app takes from the models.',
      '',
      arg => SWIFT_CONFIG = arg
    ]
  },

  tasks: {
    swift: [
      'swift',
      'Write the Swift files that changed.',
      [],
      function swift() {
        this.pmake.bind(
          this,
          `-makers=Swift -flags=${this.flag('js,java')} -pom=${POMS} -builddir=${BUILD_DIR} -swiftConfig=${SWIFT_CONFIG}`
        )();
      } ],
    swiftCheck: [
      'swift-check',
      'Fail when a Swift file is out of date.',
      [],
      function swiftCheck() {
        this.pmake.bind(
          this,
          `-makers=Swift -flags=${this.flag('js,java')} -pom=${POMS} -builddir=${BUILD_DIR} -swiftConfig=${SWIFT_CONFIG} -swiftCheck=true`
        )();
      } ]
  }
});
