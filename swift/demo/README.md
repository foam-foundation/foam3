# Barns: the demo app of the Swift support

This app shows barns and their gates on an iPhone. All of its screens come from the FOAM models in
`models/`. The rows stay in memory, so the app needs no server and no password.

## What you need

- A Mac with Xcode 26 or newer, and a simulator with iOS 26 or newer.
- Node, and `npm ci` done in foam3's folder.
- [XcodeGen](https://github.com/yonaskolb/XcodeGen): `brew install xcodegen`.

## Run it

Run these commands in foam3's folder.

```sh
# 1. write the Swift files of the models into swift/demo/Barns/Model
node tools/build.js -TSwift --poms:pom,swift/demo/models/pom --swift-config:swift/demo/barns.js --swift

# 2. make the Xcode project
(cd swift/demo && xcodegen)

# 3. open it, choose a simulator, and press Run
open swift/demo/Barns.xcodeproj
```

## Change a model

Change a label in `models/Barn.js`, then do step 1 again and press Run. The maker writes only the
files that changed.

To check that the Swift files are up to date, use `--swift-check` in place of `--swift`.

## What is here

| File | What it is |
|---|---|
| `models/` | five FOAM files, and the `pom.js` that names them |
| `barns.js` | the config file: which models and DAOs the app takes |
| `Barns/BarnsApp.swift` | all the Swift that a person writes: two tabs and the rows |
| `project.yml` | the Xcode project, as XcodeGen reads it |

The guides explain each part: `doc/guides/SwiftFirstApp.md`, `SwiftModelWords.md` and `SwiftInside.md`.
