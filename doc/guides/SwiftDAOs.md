<flow name="SwiftDAOs" category="DOC/GUIDE" spid="foam" label="DAOs on the phone" accessLevel="PUBLIC_RO" description="A DAO around a DAO in Swift: a rule of your own, a cache that works with no connection, and changes that wait on the phone until they can be sent." keywords="swift,iphone,ios,dao,cache,offline,sync,easydao,guide,knowledge"/>

# DAOs on the phone

## The problem

Dana stands in a barn with no signal. She wants to see the gates, and to write down that one is closed. An app that asks the server for each thing can do neither.

**The idea is foam3's own: a DAO goes around another DAO.** The screens ask `gateDAO`, and do not know what stands behind the name. So you add a cache, or a rule of your own, and no screen changes.

```text
 the screens            DAOController(x: x, daoKey: "gateDAO", …)
    |
    v
 CachingDAO             a copy of all rows, in a file on the phone
    v
 StoreAndForwardDAO     a change that cannot be sent waits here
    v
 ClientDAO              sends each call to the server
```

You write this:

```swift
let x = Context(box: server, models: Context.served)
  .with(EasyDAO(of: Barn.self, daoKey: "barnDAO", cache: true))
  .with(EasyDAO(of: Gate.self, daoKey: "gateDAO", saf: true))
```

New here? [A first iPhone app from a FOAM model](#flow_/SwiftFirstApp?flowMode=PRESENTATION) makes the app.

## Which setting do I need?

| You want | Setting |
|---|---|
| a list that opens at once, and with no connection | `cache: true` |
| changes with no connection as well | `saf: true` |
| rows that nobody changes on the phone | `readOnly: true` |

`saf` stands for "store and forward", as in foam3's `EasyDAO`. It comes with `cache`, because the copy on the phone says what a person changed.

A DAO without these settings asks the server each time. Leave them out for a DAO with a very large number of rows, because `cache` and `saf` copy all of them.

**`saf` needs to know who is signed in**, so that a change never goes out as somebody else. Give the box the id of the person:

```swift
let session = randomGUID(), http = RetryBox(HTTPBox(server: url))
let guest = Context(box: SessionClientBox(http, sessionId: session))
guard let user = try await guest.auth.login(identifier: name, password: password) else { return }

let server = SessionClientBox(http, sessionId: session, userId: user.id)
```

With no `userId`, nothing waits: a save with no connection is an error, and the log says why.

A list with a cache also keeps the currencies of its amounts on the phone.

## What a person sees

Dana closes the "North gate" with no signal. She saves as always, and the row gets a mark. At the desk, Sam renames the gate to "Main gate". When Dana has a signal again, her change goes out by itself. Both now see "Main gate", closed.

If both changed the same thing, nobody's work is overwritten. The app asks:

![On the left a list of gates with a bar that says that 1 change needs an answer, and a mark on one row. On the right the page Not sent yet, with the value of both people and the buttons Keep mine and Take theirs](images/swift-daos-unsent.png)

| What happened | What the app does |
|---|---|
| two people changed different properties | both changes stay |
| two people changed the same property | it asks |
| one person deleted the row, and the other one changed it | it asks |
| the answer to a save got lost | it looks at the server's row, and does not send the change twice |
| the server refuses a change | the change waits with the server's reason. The other changes still go out |
| a gate belongs to a new barn, and the barn is not sent yet | the gate waits for the barn |
| the person discards or deletes that new barn | it asks about the gate |

FoamUI's screens do all of this. They send what waits when a screen opens, when the person comes back to the app or pulls the list, and when the connection is back. While the app is closed, nothing is sent.

**What needs a connection:**

- the first read of a DAO. Before it, a new row can wait, but nobody can change that row again until there is a connection.
- a new row whose id is a number, or an id that a person types. For any other text id, the phone makes the id.
- `removeAll` and `cmd`.

**One case can surprise you.** Dana makes a gate, the server saves it, and the answer gets lost. Before Dana's phone tries again, Sam deletes the gate. The phone cannot tell a deleted row from one that never arrived, so it makes the gate again.

## A rule of your own

A decorator is a struct with a `delegate`. It has only the calls that it changes:

```swift
struct OnlyNamedBarns: ProxyDAO {
  var delegate: any DAO<Barn>

  func put(_ barn: Barn) async throws -> Barn {
    guard !barn.name.isEmpty else { throw NoName() }
    return try await delegate.put(barn)
  }
}
struct NoName: Error {}

let named = x.with("barnDAO", OnlyNamedBarns(delegate: x.barnDAO))
```

Every screen that gets `named` now has the rule. It helps the person, and it does not guard your data: a rule that must hold belongs on the server.

## Questions to a DAO

They are the ones that you know from foam3, and they work the same with and without a cache:

```swift
let wide = x.gateDAO.where(GT(Gate.WIDTH, 3)).orderBy(Gate.NAME)
let gates = try await wide.limit(10).select()
let count = try await wide.count()
let widest = try await x.gateDAO.select(Max(Gate.WIDTH)).value
let perBarn = try await x.gateDAO.select(GroupBy(Gate.BARN_ID, Count())).groups
try await x.gateDAO.where(EQ(Gate.BARN_ID, "2")).removeAll()
```

- The sinks are `ArraySink`, `Count`, `Sum`, `Average`, `Min`, `Max` and `GroupBy`.
- `x.gateDAO.live` asks the server, also when there is a cache.
- `MDAO([…])` is a DAO in memory, for a test.

## An app with screens of its own

It calls `refresh` when it opens and when the connection is back:

```swift
if let problem = await x.refresh() { print("The server gave no answer:", problem) }
```

It finds the waiting changes in `x.unsent`, which is a DAO too:

```swift
for change in try await x.unsent.select() where change.waitsFor == .CONFLICT {
  print(change.conflicts, change.wanted, change.theirs)
  try await change.keepMine(x)
}
```

The other answers are `takeTheirs(x)`, `sendAgain(x)` and `giveUp(x)`.

To save an edit, read the row again, change it, and put it:

```swift
guard var newest = try await x.gateDAO.find(gate.id) else { return }
newest.name = "Main gate"
try await x.gateDAO.put(newest)
```

`put` compares with the row that the phone has at that moment. A row that you read a minute ago would undo what Sam changed since then. FoamUI's form does this for you, and it asks when Sam changed the same property.

## When a person signs out

```swift
x.storage.clear()
```

This deletes the copies. Changes that were not sent stay on the phone, and only the same person on the same server sees them again. Files of both kinds are locked with the phone, and are in no backup.

## The same names as in foam3

| In Swift | In foam3 | What is different |
|---|---|---|
| `ClientDAO`, `ProxyDAO`, `MDAO`, `ReadOnlyDAO` | the same | an `MDAO` has no indexes |
| `CachingDAO` | the same | its copy stays on the phone when the app ends |
| `JDAO`, `F3FileJournal` | the same | the same format of the file |
| `StoreAndForwardDAO` | the same | it sends only what the person changed, and it asks when two people changed the same |
| `EasyDAO` | the same | it has the settings for a phone. Those for a server, such as `authorize`, stay on the server |

## Where to go next

- [What each word of a model becomes on the phone](#flow_/SwiftModelWords?flowMode=PRESENTATION)
- [How the Swift support works inside](#flow_/SwiftInside?flowMode=PRESENTATION)
