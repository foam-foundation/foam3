// swift-tools-version: 6.2
/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

import PackageDescription

let package = Package(
  name: "FoamKit",
  defaultLocalization: "en",
  platforms: [.iOS(.v26), .macOS(.v26)],
  products: [
    .library(name: "Foam", targets: ["Foam"]),
    .library(name: "FoamUI", targets: ["FoamUI"]),
  ],
  targets: [
    // foam3's client in Swift: objects, properties, queries, DAOs and boxes. It knows no app.
    .target(name: "Foam"),
    // Screens made from a model alone: a list, a record and a form.
    .target(name: "FoamUI", dependencies: ["Foam"], resources: [.process("Localizable.xcstrings")], swiftSettings: [.defaultIsolation(MainActor.self)]),
    // The models of the tests of FoamUI, written by tools/SwiftMaker.js from Tests/models. Never edited.
    .target(name: "FarmModel", dependencies: ["Foam"], path: "Tests/FarmModel"),
    .testTarget(name: "FoamTests", dependencies: ["Foam", "FarmModel"]),
    .testTarget(name: "FoamUITests", dependencies: ["FoamUI", "FarmModel"], swiftSettings: [.defaultIsolation(MainActor.self)]),
  ],
  swiftLanguageModes: [.v6]
)
