<flow name="SwiftFirstApp" category="DOC/GUIDE" spid="foam" label="A first iPhone app from a FOAM model" accessLevel="PUBLIC_RO" description="From one FOAM model to a list, a form and a record page on an iPhone simulator, first with rows in memory and then with your server." keywords="swift,iphone,ios,swiftui,model,guide,knowledge"/>

# A first iPhone app from a FOAM model

## The problem

You have a FOAM model, and FOAM gives you a web app for it. Now somebody wants the same rows on an iPhone.

By hand, you would write the class again in Swift, then a list, a form and a page for one record. You would also write each label and each check a second time. After the next change of the model, the two copies say different things.

**The idea: the model stays the one source, as it already is for Java.**

```text
 Barn.js            you write this, once
    |
    |  the build task "swift"
    v
 Barn.swift         the class, with what the model says about each field
    |
    |  one line: DAOController(x: x, daoKey: "barnDAO", title: "Barns")
    v
 a list, a form and a record page on the phone
```

This guide builds the three screens below. No Swift in it names a field, except for two barns to look at.

![The list of barns, the form for a new barn, and the page of one barn](images/swift-first-app-screens.png)

## Before you start

You need three things:

- A Mac with Xcode 26 or newer, and a simulator with iOS 26 or newer.
- What foam3 needs: Java, Maven and Node.
- [XcodeGen](https://github.com/yonaskolb/XcodeGen), which makes the Xcode project from a short text file: `brew install xcodegen`.

The steps of this guide ran on 2026-12-25 with Xcode 27.3, Node 24 and an iOS 26.5 simulator.
Not tried: a real iPhone and a real iPad.

## 1. Make the app

Make a folder `barns` with a fresh checkout of foam3 in it, as `barns/foam3`. **Run every command of this guide in that folder**, not in foam3.

foam3 can make a new app around itself:

```sh
(cd foam3 && npm ci)
(cd foam3 && ./build.sh -T+setup/Project --appName:barns --modelName:barn --package:com.example.barns --adminPassword:badpassword)
```

You now have an app with one model, its DAO, a menu and a demo user:

```text
 barns/
    foam3/
    src/com/example/barns/Barn.js     the model
    journals/                         the DAO, the menu, the permissions
    deployment/demo/                  a demo user
```

## 2. Write the model

Replace the model. `src/com/example/barns/Barn.js`:

```js
foam.CLASS({
  package: 'com.example.barns',
  name: 'Barn',

  tableColumns: [ 'name', 'town', 'stalls' ],

  properties: [
    { class: 'String', name: 'id', createVisibility: 'HIDDEN', updateVisibility: 'RO' },
    { class: 'String', name: 'name', required: true },
    { class: 'String', name: 'town' },
    { class: 'Int', name: 'stalls', min: 0, max: 60 },
    { class: 'Date', name: 'built' }
  ],

  methods: [
    function toSummary() { return this.name; }
  ]
});
```

The id is a text here. The new app counts its ids (1, 2, 3), so tell its DAO to use long random ids:

```sh
sed -i '' 's/setSeqNo/setGuid/' journals/services.jrl
```

Why a random id: the phone can make one itself. When the connection breaks during a save, the phone sends the same id again, and you get one barn and not two.

## 3. The Swift support

foam3 has it, so there is nothing to install. It has two parts. The **maker** (`foam3/tools/SwiftMaker.js`) runs in the build and writes Swift. **FoamKit** (`foam3/swift/FoamKit`) is a Swift package that the app uses: `Foam` (rows, DAOs, the way to the server) and `FoamUI` (the screens).

Make a folder for the Swift of your app:

```sh
mkdir -p ios/Barns
```

## 4. Write the Swift class

A small file says what the app takes from your models. `ios/barns.js`:

```js
module.exports = {
  folder: 'Barns/Model',                    // where the Swift goes, beside this file
  models: [ 'com.example.barns.Barn' ],     // the FOAM classes that the app needs
  daos: [ 'barnDAO' ],                      // the DAOs that it reads
  services: [],
  themes: [],
  colors: []
};
```

Now run the maker. This line stands near the end of what it says:

```sh
node foam3/tools/build.js -TSwift --swift-config:ios/barns.js --swift
```

```text
[Swift] 3 files: 3 written, 0 removed.
```

Open `ios/Barns/Model/Barn.swift`. Each property has the words of the model with it:

```text
public static let NAME: Property<String> = Property("name", of: classInfo, value: "", label: "Name", isRequired: true)
public static let STALLS: Property<Int> = Property("stalls", of: classInfo, value: 0, label: "Stalls", limits: Limits(min: 0, max: 60))
```

Never change these files by hand. Change the model, and run the maker again.

## 5. Write the app

This is all the Swift that you write. `ios/Barns/BarnsApp.swift`:

```swift
import Foam
import FoamUI
import SwiftUI

@main
struct BarnsApp: App {
  private let x = Context(box: twoBarns, models: Context.served)

  var body: some Scene {
    WindowGroup {
      NavigationStack { DAOController(x: x, daoKey: "barnDAO", title: "Barns") }
    }
  }
}

/// Two barns in memory, for a first look with no server.
let twoBarns = MemoryBox([
  "barnDAO": [
    Barn { $0.id = "1"; $0.name = "North barn"; $0.town = "Souris"; $0.stalls = 12 },
    Barn { $0.id = "2"; $0.name = "Old barn"; $0.town = "Charlottetown"; $0.stalls = 6 }
  ]
])
```

`x` is the context, as in FOAM: a screen asks it for its DAOs. A **box** is something that you can send a message to. A `MemoryBox` keeps its rows in memory. It has no users, so everybody may do everything.

The Xcode project comes from one more file. `ios/project.yml`:

```yaml
name: Barns
options:
  bundleIdPrefix: com.example
  deploymentTarget: { iOS: "26.0" }
settings:
  base: { SWIFT_VERSION: "6.0" }
packages:
  FoamKit: { path: ../foam3/swift/FoamKit }
targets:
  Barns:
    type: application
    platform: iOS
    sources: [ Barns ]
    dependencies:
      - { package: FoamKit, product: Foam }
      - { package: FoamKit, product: FoamUI }
    info:
      path: Barns/Info.plist
      properties:
        UILaunchScreen: {}
        NSAppTransportSecurity: { NSAllowsLocalNetworking: true }   # plain http, but only to this Mac and the local network
```

## 6. Run it

Make a simulator, build the app, and start it. The first build takes about a minute.

```sh
xcrun simctl create barns "iPhone 17"
xcrun simctl boot barns
(cd ios && xcodegen)
(cd ios && xcodebuild -project Barns.xcodeproj -scheme Barns -destination 'platform=iOS Simulator,name=barns' -derivedDataPath build -quiet build)
xcrun simctl install barns ios/build/Build/Products/Debug-iphonesimulator/Barns.app
xcrun simctl launch barns com.example.Barns
sleep 5
xcrun simctl io barns screenshot barns.png
```

`barns.png` is a picture of the first screen. To use the app yourself, open `ios/Barns.xcodeproj` in Xcode, choose the simulator "barns", and press Run.

Try these four things. The model gives all of them:

| Do this | You see | The words in the model |
|---|---|---|
| Press **+** | "Name · Required", and Save is off | `required: true` |
| Type 61 at Stalls, then tap another field | "This must be 60 or less." under Stalls, and Save is off | `max: 60` |
| Look for the id in the form | it is not there | `createVisibility: 'HIDDEN'` |
| Tap a barn | its name is the title of the page | `toSummary` |

## 7. Connect it to your server

The rows in memory are gone when the app stops. Now the app gets its rows from the server that step 1 made.

**A permission first.** The new app gives its group `barn.delete.*`, but foam3 asks for `barn.remove.*` before it deletes a row. Without this line the phone shows no Delete:

```sh
sed -i '' 's/barn\.delete/barn.remove/' journals/groupPermissionJunctions.jrl
```

Start the server in a second terminal, also in the folder `barns`. It is ready when `http://localhost:8260` shows a page to sign in.

```sh
./deployment/demo/run.sh -W8260 --app-root:/tmp/barns --system-property:Dhttp.bindAddress=127.0.0.1,DSocketServer.bindAddress=127.0.0.1
```

> [!WARNING]
> **Keep the last option.** Without it, foam3 listens on every address of your Mac, and the new app has a demo user with a known password. Everybody on your network could then sign in. With it, only this Mac can reach the server. The simulator runs on this Mac, so it can too.

**The way to sign in.** The app needs one class and one service more, so add them. `ios/barns.js`:

```js
module.exports = {
  folder: 'Barns/Model',
  models: [
    'com.example.barns.Barn',
    { id: 'foam.core.auth.User', only: [ 'id', 'userName' ] }     // only these two properties of it
  ],
  daos: [ 'barnDAO' ],
  services: [ { name: 'auth', of: 'foam.core.auth.AuthService', methods: [ 'login' ] } ],
  themes: [],
  colors: []
};
```

```sh
node foam3/tools/build.js -TSwift --swift-config:ios/barns.js --swift
```

The maker says that the phone cannot run two functions of `User`. That is fine here: this app shows no users.

The app asks for a name and a password, and then shows the same screen as before. `ios/Barns/BarnsApp.swift`:

```swift
import Foam
import FoamUI
import SwiftUI

@main
struct BarnsApp: App {
  @State private var x: Context?

  var body: some Scene {
    WindowGroup {
      if let x {
        NavigationStack { DAOController(x: x, daoKey: "barnDAO", title: "Barns") }
      } else {
        SignIn { x = $0 }
      }
    }
  }
}

struct SignIn: View {
  let onDone: (Context) -> Void
  @State private var name = ""
  @State private var password = ""
  @State private var problem = ""

  var body: some View {
    Form {
      TextField("Username", text: $name).textInputAutocapitalization(.never).autocorrectionDisabled()
      SecureField("Password", text: $password)
      Button("Sign in") { Task { await signIn() } }
      Text(problem).foregroundStyle(.red)
    }
  }

  private func signIn() async {
    // the client makes the id of the session, as the browser does; signing in ties it to the person
    let server = HTTPBox(server: URL(string: "http://localhost:8260")!)
    let x = Context(box: SessionClientBox(server, sessionId: randomGUID()), models: Context.served)
    do {
      _ = try await x.auth.login(identifier: name, password: password)
      onDone(x)
    } catch { problem = error.localizedDescription }
  }
}
```

Only the box changed: `HTTPBox` sends each message to the server, and `SessionClientBox` puts the session on it. The list, the form and the page are the same line as in step 5.

The maker wrote two new files, `User.swift` and `AuthService.swift`. The Xcode project learns of new files from `xcodegen`, so it runs first. After a change inside a file you do not need it.

```sh
(cd ios && xcodegen)
(cd ios && xcodebuild -project Barns.xcodeproj -scheme Barns -destination 'platform=iOS Simulator,name=barns' -derivedDataPath build -quiet build)
xcrun simctl install barns ios/build/Build/Products/Debug-iphonesimulator/Barns.app
xcrun simctl launch --terminate-running-process barns com.example.Barns
```

Sign in as `demo`. The password is on the first line of `deployment/demo/users.jrl`. iOS may ask to save the password: "Not Now" is fine. Make a barn on the phone. The server writes it in its journal at once: look in `/tmp/barns/barns/journals/com.example.barns.Barn`. Delete is behind the three dots on the page of a barn.

## 8. Change the model

Add one line to the properties in `Barn.js`, after `built`:

```sh
sed -i '' "s/name: 'built' }/name: 'built' },\n    { class: 'Boolean', name: 'heated', help: 'Warm enough for foals' }/" src/com/example/barns/Barn.js
```

A check can tell you that the Swift is older than the model. It stops with an error, so it fits in a CI job:

```sh
node foam3/tools/build.js -TSwift --swift-config:ios/barns.js --swift-check
```

```text
[Swift] out of date: Barn.swift. To write them, run the same command with --swift in place of --swift-check.
```

Run the maker, and build the app again. The form now has a switch "Heated" with your words under it. The server learns the new property when you start it again.

```sh
node foam3/tools/build.js -TSwift --swift-config:ios/barns.js --swift
(cd ios && xcodebuild -project Barns.xcodeproj -scheme Barns -destination 'platform=iOS Simulator,name=barns' -derivedDataPath build -quiet build)
xcrun simctl install barns ios/build/Build/Products/Debug-iphonesimulator/Barns.app
xcrun simctl launch --terminate-running-process barns com.example.Barns
```

## When something goes wrong

| What you see | Why | What to do |
|---|---|---|
| `main actor-isolated default value in a nonisolated context` | The target has "Default Actor Isolation" set to MainActor. A new project from Xcode has that | Set it to nonisolated for the target that holds the made files |
| No **+**, no Edit, no Delete | The server says that this person has no permission. The phone asks for `barn.create`, `barn.update.<id>` and `barn.remove.<id>` | Give the group the permission |
| `No CSpec named gateDAO gives a class` | The maker found no row for that DAO in a `services.jrl` | Write the class beside the name: `{ name: 'gateDAO', of: 'com.example.barns.Gate' }` |
| `cannot find type 'Gate' in scope`, for a class that the maker wrote | The Xcode project does not know the new file yet | `(cd ios && xcodegen)` |

## Where to go next

- [What each word of a model becomes on the phone](#flow_/SwiftModelWords?flowMode=PRESENTATION): sections, actions, relationships, and what the phone leaves out.
- [DAOs on the phone](#flow_/SwiftDAOs?flowMode=PRESENTATION): a cache that also works with no connection, and a rule of your own.
- [How the Swift support works inside](#flow_/SwiftInside?flowMode=PRESENTATION): for the person who has to keep it working.
- The demo app in `foam3/swift/demo`: barns and gates, ready to run.
