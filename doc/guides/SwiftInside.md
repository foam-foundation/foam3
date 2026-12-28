<flow name="SwiftInside" category="DOC/GUIDE" spid="foam" label="How the Swift support works inside" accessLevel="PUBLIC_RO" description="For the person who keeps the Swift support of FOAM working: the maker, the functions of a model on the phone, the boxes, the DAO in memory, and the tests." keywords="swift,iphone,ios,maker,build,box,javascriptcore,tests,guide,knowledge"/>

# How the Swift support works inside

## The problem

You keep foam3 working, and somebody reports: "My field shows on the web and not on the phone." Or: "Swift does not know my new kind of property." You did not write the Swift support. Where do you look?

**The idea: Swift gets what Java already has.** A maker writes one class for each model, and a small runtime does the rest. So the parts have the names that you know: a `Context`, a `DAO`, a `Box`, a `Property` that knows how it is shown.

The example in this guide is one line of the model of a barn. It says that 90 horses do not fit in 12 stalls. We follow it from the model to the words on the phone:

```text
 Barn.js              validateObj: function(horses, stalls) { … }
    |
    |  1. THE MAKER, in the build
    v
 Barn.swift           HORSES: Property(…, checks: [ModelFunction("….horses.validateObj")])
 ModelFunctions.swift the JavaScript of the function, as it stands in the model
    |
    |  2. THE RUNTIME, on the phone
    v
 the form             "There are more horses than stalls."
    |
    |  3. THE BOXES
    v
 the server           barnDAO.put
```

New here? [A first iPhone app from a FOAM model](#flow_/SwiftFirstApp?flowMode=PRESENTATION) makes the app that this guide opens up.

## Where is what

| Part | Where | What it does |
|---|---|---|
| the maker | `foam3/tools/SwiftMaker.js`, `foam3/tools/swift/` | reads the models in the build, writes Swift |
| the build task | `foam3/tools/SwiftTooling.js` | gives `build.js -TSwift` its flags |
| `Foam` | `foam3/swift/FoamKit/Sources/Foam` | rows, properties, DAOs, boxes, the functions of the model. No screens |
| `FoamUI` | `foam3/swift/FoamKit/Sources/FoamUI` | the list, the record page, the form, in SwiftUI |
| the made files | a folder of the app, such as `ios/Barns/Model` | one Swift file for each class. Never changed by hand |
| the config file | in the app, such as `ios/barns.js` | what this app takes from its models |
| the demo app | `foam3/swift/demo` | barns and gates, with rows in memory |
| the models that `FoamUI` reads itself | `foam3/swift/FoamKit/models.js` | foam3's `Menu`, `DAOMenu2`, `DAOControllerConfig` and `Currency`. The maker writes them into `Sources/FoamUI/Model` |

The maker is about 2,100 lines, and the two packages are about 12,000 lines, with their comments. None of it knows an app.

## 1. The maker

It has the shape of foam3's `JavaMaker.js`: `init`, then the build loads the models, then `end` writes. It writes in five steps:

```text
 the config file  ->  the classes that it names, and every enum and class that they hold
                  ->  one Swift file for each class     (axioms.js, writer.js)
                  ->  the functions of the models       (one file for the whole app)
                  ->  Context.swift: the DAOs and the services by name
                  ->  only files that changed are written; files of a class that is gone are removed
```

This is what it makes of the barn:

```text
public static let STALLS: Property<Int> = Property("stalls", of: classInfo, value: 0, label: "Stalls", limits: Limits(min: 0, max: 60))
public static let HORSES: Property<Int> = Property("horses", of: classInfo, value: 0, label: "Horses", checks: [ModelFunction("com.example.barns.Barn.horses.validateObj", in: .model, reads: [STALLS, HORSES])])
```

`HORSES` is a value that you can pass on, as `Barn.HORSES` is in JavaScript. A screen gets the list of properties and asks each one. A query uses the same value: `EQ(Gate.BARN_ID, barn.id)`.

**A new kind of property.** The Swift type of a property class is a refinement, as `javaType` is. It stands in `tools/swift/refinements.js`, in the package `foam.swift.refines`. A property class with no Swift type of its own becomes `JSON`: the value travels, and nobody can type it. The refinement also says how the `value` of a property is written in Swift.

**Two uses in a build.** `--swift` writes. `--swift-check` writes nothing, and stops with an error when a file on disk is old. That one is for CI.

## 2. The functions of a model

**The problem.** A model is not only data. `validateObj`, `visibility`, `expression` and `isAvailable` are JavaScript. Writing them again in Swift makes a second copy, and one day the two copies differ.

**The answer.** iOS has a JavaScript engine of its own, called JavaScriptCore. So the function runs on the phone as it stands in the model.

The function alone is not enough: this one says `this.TOO_MANY`, which is a message of the model. So the maker reads the function (with uglify-js, which foam3 has already) and takes along what it names: enums, messages, constants, helper functions, and what those name in turn. So it must see each name: `this.TOO_MANY`, or `var self = this; self.TOO_MANY`. When `this` goes where the maker cannot see the names, as in `this[key]`, the function is not written. This is the text that the phone gets for our line:

```text
put("com.example.barns.Barn.prototype.TOO_MANY", "There are more horses than stalls.");
defineFunction("com.example.barns.Barn.horses.validateObj", "com.example.barns.Barn", ["horses","stalls"], function(horses, stalls) { return horses > stalls ? this.TOO_MANY : ''; });
```

On the phone it goes like this:

1. A person leaves the field Horses. The form asks each check of the property.
2. `ModelFunction` puts the properties that the function reads into a small object: `{ "horses": 90, "stalls": 12 }`. The maker wrote down which ones (`reads:`).
3. The engine runs the function and gives "There are more horses than stalls."
4. The form shows the words, and Save is off.

The engine starts at the first question and stays. All functions of an app share it, one at a time.

**When a function cannot run, there are two nets:**

- **In the build.** A function that needs a DAO, a service or an answer from later is not written, and the build says why. [What the phone leaves out](#flow_/SwiftModelWords?flowMode=PRESENTATION) has the list.
- **On the phone.** A function that throws gives no answer. The careful choice then wins: a field is hidden or read-only, and an action asks before it runs. A worked-out field says "This could not be worked out." and never shows its default as if it were the value. A function that reads such a field fails as well. The same goes for a value that this app cannot read, such as a new enum value from a newer server, and for an answer of a function that it cannot read. The phone writes the fault in its log.

To read that log from a simulator:

```sh
xcrun simctl spawn barns log show --last 10m --predicate 'subsystem == "foam"'
```

It gives lines such as this one:

```text
[foam:modelFunctions] com.example.barns.Barn.freeStalls.expression: Error: No roof
```

## 3. The boxes

**The problem.** Some things have to happen to each call, whatever it asks: a session on it, or a second try when the connection breaks. You do not want to write that in each DAO.

**The answer** is foam3's own: a box around a box. A `Box` has one method, `send(message)`. A DAO makes a message, and the boxes pass it on. This is the chain of an app with a server:

```text
 x.barnDAO.find("1")
    |
    v
 SessionClientBox    puts the session on it, knows who is signed in, and says when the person has to sign in again
    v
 RetryBox            sends a read once more when the connection broke; never a write
    v
 HTTPBox             POST /service/barnDAO
```

In Swift, with `url`, and with the `sessionId` and the `user` of the sign-in:

```swift
let server = SessionClientBox(RetryBox(HTTPBox(server: url)), sessionId: sessionId, userId: user.id)
let x = Context(box: server, models: Context.served)
```

The message on the wire is the one that foam3's JavaScript client sends: an `Envelope` with a `SessionedMessage` with an `RPCMessage`. **So the server needs no change.** The guide with the first app uses only two of these boxes, and an app takes the ones that it needs.

More boxes stand beside the chain:

- `WebSocketBox` listens to the changes of a DAO, for a list that changes while you look at it. It works while the app is open. When the person comes back to the app, the screens read their rows again.
- `CachingBox` and `OfflineBox` keep the answers of a service, for a screen of your own that shows them with no connection. For the rows of a DAO, use the DAOs of part 4: they can answer a new question, and a box only knows the questions that it has heard before.
- `EvictingBox` gives a kept answer a last time and removes it.

## 4. The DAOs

`DAO` is an interface, as in Java and JavaScript, and each part has the name that it has in foam3. `x.barnDAO` is a `ClientDAO`: it sends each call to the server. A DAO can go around another DAO, so an app adds a rule or a cache without a change in its screens. [DAOs on the phone](#flow_/SwiftDAOs?flowMode=PRESENTATION) shows how.

A query is answered in one place, as in foam3: each mlang has its `f`, and each order its `compare`. An `MDAO` uses them for its rows in memory. It has no indexes, so it looks at every row. A predicate that the phone cannot read is an error, and never "all rows".

`MemoryBox` stands in for a whole server. It has an `MDAO` for each `daoKey`, and gives a new row the next number for its id. That makes it good for two things: a first look at a screen with no server, and tests.

It has no permissions. When a screen asks whether a person may do something, it says yes. So it shows every button, and it is not the place to test permissions.

**The rows on the phone.** A `JDAO` writes them to a file in the format of a foam3 journal. `CachingDAO` fills it when the app opens, and replaces all rows in one step. So a row that was deleted on the server goes away here too.

**The changes that wait.** A `StoreAndForwardDAO` adds each change to `x.unsent`: the row as the phone had it, and the row as the person wants it. `Sender` sends them. For each one it reads the server's row, puts only the changed properties on it, and saves that. When it cannot do that without a guess, the change waits for a person, and `waitsFor` says for what. An error of the server that says nothing about the row is tried 5 times first.

**The person.** The files belong to one person. When another person signs in, the copies are deleted, and the changes of the first one stay hidden and unsent.

**A limit.** Somebody else can save between the moment when the phone reads the server's row and the moment when it saves. Then the last save wins, as in foam3's web client.

Two answers differ between a server and the phone:

- A `GroupBy` over a date has a group for each second on the server, and for each millisecond on the phone.
- A list with no order can have its rows in another order.

## 5. The screens

`FoamUI` has one screen for each question, and none of them knows a class:

| Screen | Its question to the model |
|---|---|
| `DAOController`, the list | which columns, which name, which texts to search |
| the record page | which sections, which fields have a value and may be seen, which actions |
| the form | which fields can be changed in this mode, and what is wrong with them |
| a related list | which rows of the other DAO belong to this row |

One thing is good to know before you change the form. It keeps two rows: the one that was read, and the one that the person types in. Only the changed fields go to the server, so a change that somebody else made in another field stays.

When somebody else changed the same field, the form says so, and the next Save is the person's choice. With `saf`, the form compares with the row that the phone has. What the phone did not know yet is found when the change goes out, and then the page "Not sent yet" asks.

## 6. How it is tested

There are three layers. The first needs only Node. The other two need a Mac.

| Layer | Runs on | What it guards |
|---|---|---|
| the maker | Node | the Swift text for each word of a model; a function gives the same answer in the engine's text as in FOAM |
| `Foam` | a Mac | rows, queries, boxes, functions, against rows in memory and small stand-ins for a server |
| `FoamUI` | a Mac | what a person can see, type and save, without drawing it |

Run them in foam3's folder:

```sh
node --test tools/swift/*.test.js
(cd swift/FoamKit && swift test)
```

On 2026-12-27 the first ran 60 tests, and the second ran 395 tests: 218 of `Foam` and 177 of `FoamUI`.

**The models of the tests.** The tests of `FoamUI` use a farm of their own, in `swift/FoamKit/Tests/models`. The maker writes its Swift into `swift/FoamKit/Tests/FarmModel`, and those files are in git, so `swift test` needs no build first. After a change of a test model or of the maker, write them again:

```sh
node tools/build.js -TSwift --poms:pom,swift/FoamKit/Tests/models/pom --swift-config:swift/FoamKit/Tests/models.js --swift
```

The workflow `.github/workflows/swift.yml` fails when they are old.

No test draws a screen. So after a change in `FoamUI`, look at it on a simulator, with the demo app.

## Which file for which fault

| Somebody says | Look first in |
|---|---|
| "The Swift does not compile" | the made file, then `tools/swift/writer.js` and `refinements.js` |
| "The field has the wrong label, order or visibility" | the made file. Is the word there? Then `FoamUI`, else `tools/swift/axioms.js` |
| "The build says that the phone cannot run this function" | the function in the model, then `tools/swift/modelFunctions.js` |
| "The check is on the web and not on the phone" | the log of the phone (part 2) |
| "The server says no" | `Box.swift`, and the permission of the person |
| "My change is not on the server" | the page "Not sent yet", then `Sender.swift` and `StoreAndForwardDAO.swift` |
| "The list shows an old row" | `CachingDAO.swift` |
| "The number of rows is wrong" | `mlang.swift` for what goes to a server and for the answer in memory, then `MDAO.swift` |

## What it does not do

- It does not write methods for you. A method comes along when the model gives it a `swiftCode`.
- It has no FOAM on the phone: no listeners, no slots, no `foam.lookup`. SwiftUI redraws what changed.
- It does not run the rules of your server. Those stay on the server, for the web and for the phone.
- A real iPhone and a real iPad were not tried, only simulators.

## Where to go next

- [A first iPhone app from a FOAM model](#flow_/SwiftFirstApp?flowMode=PRESENTATION)
- [What each word of a model becomes on the phone](#flow_/SwiftModelWords?flowMode=PRESENTATION)
- [DAOs on the phone](#flow_/SwiftDAOs?flowMode=PRESENTATION)
