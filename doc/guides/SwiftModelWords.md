<flow name="SwiftModelWords" category="DOC/GUIDE" spid="foam" label="What each word of a model becomes on the phone" accessLevel="PUBLIC_RO" description="Labels, sections, checks, actions, relationships and worked-out fields of a FOAM model on an iPhone, and what the phone leaves out." keywords="swift,iphone,ios,swiftui,model,section,action,relationship,visibility,guide,knowledge"/>

# What each word of a model becomes on the phone

## The problem

On the web you know what `section` or `required` does. On the phone somebody else made the screens, so you cannot see which words of your model they read. You could try each word. This guide has done that.

**The idea: a property says how it is shown, and the screens only ask.** This is the same as in U2. So the words that you know do the same work on the phone. A few are left out, and the build names those.

The example is an app for barns and gates. It is the app of [the first guide](#flow_/SwiftFirstApp?flowMode=PRESENTATION), with a bigger model. The whole model is at the end of this page.

![The list of barns, and the page of the North barn in two halves](images/swift-model-words-record.png)

| Word in the model | On the phone |
|---|---|
| `tableColumns`, `searchColumns`, `toSummary` | [the list](#the-list) |
| `label`, `help`, `section`, `order`, `view` | [the page and the form](#the-page-and-the-form) |
| `visibility` and the like | [who can change what](#who-can-change-what) |
| `required`, `min`, `max`, `validateObj` | [what is right to type](#what-is-right-to-type) |
| `expression`, `getter` | [worked-out fields](#worked-out-fields) |
| `actions` | [buttons](#buttons) |
| `FObjectProperty`, `FObjectArray` | [records inside a record](#records-inside-a-record) |
| `Reference`, `foam.RELATIONSHIP` | [rows of another DAO](#rows-of-another-dao) |

## The list

```js
tableColumns: [ 'name', 'town', 'state', 'freeStalls' ],
searchColumns: [ 'name', 'town' ],
```

An iPhone is too narrow for a table. A row there has:

- the name of the record, which is its `toSummary`. A record with no `toSummary` shows its id.
- under it, the first two columns that say more than the name. A number, a yes or no, and a reference are left out here, because they say little without the label of their column.

A wide screen, such as an iPad, shows the columns as a table:

![The same barns as a table on an iPad simulator, with the columns Name on the sign, Town, State and Free Stalls](images/swift-model-words-table.png)

The search looks in the texts among `searchColumns`. A model without `searchColumns` is searched in the texts among its table columns. With no text there either, the list has no search field. A person can choose other columns, sort, filter, export and import from the buttons over the list. A list from a menu follows the settings of the menu too: its title, columns, order and `predicate`, and whether a person may create, change or delete a row. A debug build logs each setting of a menu that the phone does not follow.

## The page and the form

```js
sections: [
  { name: 'horsesInside', title: 'Horses', order: 2 },
  { name: 'place',        title: 'Place',  order: 1 },
```

```js
{ class: 'String', name: 'name', label: 'Name on the sign', required: true, maxLength: 40, section: 'place', order: 1 },
```

- **Sections** stand in their `order`, with their title. "Place" comes first here, although the model names it second.
- **Fields** stand in their `order` inside a section. Fields with no section come last, under no title. The id stands after all of them.
- `label` is the name of the field. Without one, FOAM makes it from the name: `freeStalls` becomes "Free Stalls". The label of a reference loses its "Id": `barnId` becomes "Barn".
- `help` stands under the field in the form.
- `isAvailable` of a section can be a function. The section "Closed" shows only when the barn is closed.

The page leaves out a field that has no value. The form shows only what a person can change, so a read-only field is on the page and not in the form.

The class of a property gives it a field to type in:

| Property | In the form |
|---|---|
| `String` | a text field. With `view: { class: 'foam.u2.tag.TextArea', rows: 3 }` it is a text area |
| `Int`, `Long`, `Double`, `Float` | a number field |
| `Boolean` | a switch |
| `Enum` | a menu with the labels of its values |
| `Date`, `DateTime` | a date picker, without or with the time |
| `UnitValue` | an amount with the decimals of its currency, such as 12.50. The row keeps 1250. The currency comes from the property in `unitPropName` |
| `Reference` | a list to pick from, with names and a search |
| `EMail`, `PhoneNumber`, `URL`, `Password` | a text field with the right keyboard; a password shows dots |
| `FObjectProperty`, `FObjectArray` | a row that opens the fields of that record |
| `FloatArray`, `Array`, `Map` | no field: the value is only shown, and left out when it is empty |

The phone does not know any other `view`. It uses the field for the class then, and the build says so.

## Who can change what

```js
{ class: 'Enum', of: 'com.example.barns.BarnState', name: 'state', createVisibility: 'HIDDEN', updateVisibility: 'RO', section: 'place', order: 4 },
```

`createVisibility` is for the form of a new row, `readVisibility` for the page, and `updateVisibility` for the form of an old row. `visibility` wins over all three, as on the web. So "State" is not in the form for a new barn. On the page a person can read it.

Each of them can be a function:

```js
{ name: 'closing',      title: 'Closed', order: 3,
  isAvailable: function(state) { return state === this.BarnState.CLOSED; } }
```

The function runs on the phone as it stands in the model. Nobody writes it again in Swift. [How it works inside](#flow_/SwiftInside?flowMode=PRESENTATION) says how.

**Permissions win.** These words close a field, also when a function says that it is open:

| Word | On the phone |
|---|---|
| `readPermissionRequired: true` | it is not on the page and not in a form. A list can have it as a column, and shows it to a person whom the server sends the value |
| `writePermissionRequired: true` | it is not in a form |
| `hidden: true` | it is never shown |
| `transient: true`, `networkTransient: true` | it is not in a form, because it is never sent |

## What is right to type

```js
{ class: 'Int', name: 'stalls', min: 0, max: 60, section: 'horsesInside', order: 1 },
{ class: 'Int', name: 'horses', section: 'horsesInside', order: 2,
  validateObj: function(horses, stalls) { return horses > stalls ? this.TOO_MANY : ''; } },
```

Save is off until every field is right. The reason stands under a field once the person has left it. On the left, 90 horses do not fit in 12 stalls, and the words are the message of the model:

![On the left the words "There are more horses than stalls." under the field Horses. On the right the question before a barn is closed](images/swift-model-words-check.png)

- `required` adds "Required" to the label.
- `min` and `max` work on a number, `minLength` and `maxLength` on a text.
- `validateObj` and `validationPredicates` give their own words.

These checks help the person. They do not guard your data: a check that only stands in JavaScript is not on the server, on the web as on the phone.

## Worked-out fields

```js
{ class: 'Int', name: 'freeStalls', section: 'horsesInside', order: 3, transient: true,
  expression: function(stalls, horses) { return stalls - horses; } },
```

The server never sends "Free Stalls", because it is `transient`. The phone works it out: 12 stalls and 9 horses give 3. This works for an `expression` and for a `getter`.

- A value that the row holds wins, as in FOAM.
- The phone never saves a worked-out value.
- A `factory` runs once, when the form of a new row opens. A person can change what it gave. A row that the app's own code makes starts with the `value` of each property.
- The maker cannot write the `value` of a date or of a nested record. A new row starts without it, and the build says so.

## Buttons

```js
{
  name: 'close',
  label: 'Close the barn',
  isAvailable: function(state) { return state === this.BarnState.OPEN; },
  confirmationRequired: function() { return true; },
  code: function() { this.state = this.BarnState.CLOSED; },
  swiftCode: 'data.state = .CLOSED'
},
```

An action is a button on the page, in its section. It needs a Swift body beside its JavaScript one: `swiftCode`. In there, `data` is the record and `x` is the context. The body runs on the newest row, and the phone saves what it changed there. A body can also call a service: `try await x.barnService.close(id: data.id)`. The page then shows the row as the server has it.

- `isAvailable` says whether the button is there, and `isEnabled` whether a person can press it.
- With `confirmationRequired` it asks first: "Close the barn “North barn”?" (the picture above, on the right).
- After "Close the barn" that button is gone, and "Open the barn" is there. The model says so with `isAvailable`.

## Records inside a record

```js
{ class: 'FObjectProperty', of: 'com.example.barns.Address', name: 'address', section: 'place', order: 3 },
```

```js
{ class: 'FObjectArray', of: 'com.example.barns.Repair', name: 'repairs' },
```

An address has no DAO of its own. It is part of its barn. On the page it is one row with its name, and a tap opens its fields. A form can also add and remove such a record. The class `Address` comes along by itself: you do not name it in the config file.

![On the left the fields of the address of a barn. On the right the list to pick the barn of a gate from](images/swift-model-words-held.png)

## Rows of another DAO

A gate points at its barn:

```js
{ class: 'Reference', of: 'com.example.barns.Barn', name: 'barnId', targetDAOKey: 'barnDAO' }
```

The form of a gate shows the barns by name (the picture above, on the right). It never asks for an id. The property needs its `targetDAOKey` for that.

The other way round, a barn has gates:

```js
foam.RELATIONSHIP({
  sourceModel: 'com.example.barns.Barn',
  targetModel: 'com.example.barns.Gate',
  forwardName: 'gates',
  inverseName: 'barnId',
  targetDAOKey: 'gateDAO',
  sourceDAOKey: 'barnDAO',
  oneWay: true
});
```

The page of a barn then has a section "Gates". It has the first five gates, and "Show all" when there are more. A relationship of many to many works too: name its junction DAO in the config file.

**A new gate for this barn.** The **+** beside "Gates" opens the form of a new gate. Its barn is filled in already, and Save puts the gate in this list. With many to many, Save also makes the row in the junction DAO. When only that second step fails, the form stays open and says so, and the next Save adds the link.

![On the left the page of the North barn with a plus beside Gates. On the right the form of a new gate, with North barn as its barn](images/swift-model-words-new.png)

The **+** is not there in these cases:

- The person sees no menu that opens `gateDAO`. In a section like this a person may do what that menu allows. With no menu they can only read the gates. That is why the app in the next part has a row in `menuDAO`.
- The person has no permission to create a gate. With many to many, they also need the permission to create a row of the junction, and to change the barn.
- The new gate could not keep its barn, for example because `barnId` has `writePermissionRequired`.
- A row of the junction needs more than its two ids.

In the last two cases the build says so. An example:

```text
gates.New: not generated, because a person needs a permission to write `barnId`
```

Is the relationship only for the phone? Then write it in the config file, in a function `refine(foam)`. Your web app does not change.

## What the phone leaves out

The phone has no FOAM in it. It cannot ask a service in the middle of a check, for example. So the maker reads each function of the model. When the phone cannot run one, the maker says so in the build and takes **the careful way**: it would rather show too little than something that is wrong.

Here is one field of a silo. Its function reads `open`, and `open` is `transient`, so the phone never gets its value:

```js
{ class: 'Boolean', name: 'open', transient: true },
{ class: 'String', name: 'seal', visibility: function(open) { return open ? foam.u2.DisplayMode.HIDDEN : foam.u2.DisplayMode.RW; } },
```

The build then says:

```text
com.example.barns.Silo.seal.visibility: the phone cannot run this function, because it reads the property `open`, which the phone does not have (it is transient, or the app's `only` list leaves it out)
```

On the phone, "Seal" is not in the form for a new silo, and read-only for an old one. The build stops for none of this, so read what it says after you change a model. It does stop for a DAO whose rows have no property `id`, such as a model with `ids: [ 'code' ]`: the phone could not tell its rows apart. These are the reasons that you can meet:

| The build says | It means | What you can do |
|---|---|---|
| it is async | the function gives its answer later | work with values that the row has |
| it reads the property `open`, which the phone does not have | `open` is `transient`, or the config file leaves it out | send the property, or give it an `expression` |
| it uses `….barnDAO` | the function needs a DAO, a service or the context | work with values that the row has |
| it reads itself | the function of a field reads that same field | leave the field itself out |
| it uses `this` in a way that the phone cannot follow | the function takes `this` apart, reads `this[key]`, gives `this` to another function, or sets `self = this` later | read each value by its name: `this.name` or `var self = this` |
| it reads from `kind` in a way that the phone cannot follow | an enum or a nested record is taken apart, read as `kind[key]`, or set to a variable later | read by name: `this.kind.label` |
| the maker cannot write it in Swift | the `value` of a property is a date, a nested record or a pattern | set it on the server, or show the field on the web only |
| the phone does not have the property `barnId` of Gate | a relationship needs that property, and `only` leaves it out, or it is `transient` | name it in `only` |
| it needs a permission | an action, a section or a relationship asks for one | show it on the web only |
| a function decides when it shows | a relationship has a function as its `visibility` | give it a fixed one, or show it on the web only |
| the app's config file lists no `hatchDAO` | a relationship leads to a DAO that the config file does not name | name the DAO and its class |
| it has no `swiftCode` | an action has only a JavaScript body | write one in Swift |
| the phone does not know the unit | `unitPropName` of a `UnitValue` names nothing that the phone has. It shows 1200 for $12.00 | name the property with the currency in `only` |

And this is what a person sees then:

| What cannot run | On the phone |
|---|---|
| the visibility of a field | not in the form for a new row, read-only for an old one |
| `isAvailable` of an action or a section | the button or the section is not there |
| `confirmationRequired` | it always asks |
| `toSummary` | the id stands there |
| `expression` | the value from the server, or no field when it is never sent |
| `validateObj` | no check on the phone |
| a `value` or a `factory` that cannot be written | a new row starts without it |

## The whole example

The same app is in foam3, in `swift/demo`, ready to run. To build it yourself, put these files in the app of the first guide, run the maker, and build. The barns and gates stay in memory, so this works with no server.

`src/com/example/barns/BarnState.js`:

```js
foam.ENUM({
  package: 'com.example.barns',
  name: 'BarnState',

  values: [
    { name: 'OPEN',   label: 'Open' },
    { name: 'CLOSED', label: 'Closed' }
  ]
});
```

`src/com/example/barns/Address.js`:

```js
foam.CLASS({
  package: 'com.example.barns',
  name: 'Address',

  properties: [
    { class: 'String', name: 'street' },
    { class: 'String', name: 'postalCode', maxLength: 7 }
  ],

  methods: [
    function toSummary() { return this.street || this.postalCode; }
  ]
});
```

`src/com/example/barns/Repair.js`:

```js
foam.CLASS({
  package: 'com.example.barns',
  name: 'Repair',

  properties: [
    { class: 'String', name: 'what', required: true },
    { class: 'Date', name: 'day' }
  ],

  methods: [
    function toSummary() { return this.what; }
  ]
});
```

`src/com/example/barns/Gate.js`:

```js
foam.CLASS({
  package: 'com.example.barns',
  name: 'Gate',

  tableColumns: [ 'name', 'width', 'barnId' ],

  properties: [
    { class: 'String', name: 'id', createVisibility: 'HIDDEN', updateVisibility: 'RO' },
    { class: 'String', name: 'name', required: true },
    { class: 'Double', name: 'width', label: 'Width in metres' },
    { class: 'Reference', of: 'com.example.barns.Barn', name: 'barnId', targetDAOKey: 'barnDAO' }
  ],

  methods: [
    function toSummary() { return this.width > 3 ? this.name + ' (carts)' : this.name; }
  ]
});
```

`src/com/example/barns/Barn.js`:

```js
foam.CLASS({
  package: 'com.example.barns',
  name: 'Barn',

  requires: [ 'com.example.barns.BarnState' ],

  tableColumns: [ 'name', 'town', 'state', 'freeStalls' ],
  searchColumns: [ 'name', 'town' ],

  messages: [
    { name: 'TOO_MANY', message: 'There are more horses than stalls.' }
  ],

  sections: [
    { name: 'horsesInside', title: 'Horses', order: 2 },
    { name: 'place',        title: 'Place',  order: 1 },
    { name: 'closing',      title: 'Closed', order: 3,
      isAvailable: function(state) { return state === this.BarnState.CLOSED; } }
  ],

  properties: [
    { class: 'String', name: 'id', createVisibility: 'HIDDEN', updateVisibility: 'RO' },
    { class: 'String', name: 'name', label: 'Name on the sign', required: true, maxLength: 40, section: 'place', order: 1 },
    { class: 'String', name: 'town', section: 'place', order: 2 },
    { class: 'FObjectProperty', of: 'com.example.barns.Address', name: 'address', section: 'place', order: 3 },
    { class: 'Enum', of: 'com.example.barns.BarnState', name: 'state', createVisibility: 'HIDDEN', updateVisibility: 'RO', section: 'place', order: 4 },

    { class: 'Int', name: 'stalls', min: 0, max: 60, section: 'horsesInside', order: 1 },
    { class: 'Int', name: 'horses', section: 'horsesInside', order: 2,
      validateObj: function(horses, stalls) { return horses > stalls ? this.TOO_MANY : ''; } },
    { class: 'Int', name: 'freeStalls', section: 'horsesInside', order: 3, transient: true,
      expression: function(stalls, horses) { return stalls - horses; } },

    { class: 'String', name: 'reason', section: 'closing', view: { class: 'foam.u2.tag.TextArea', rows: 3 } },
    { class: 'FObjectArray', of: 'com.example.barns.Repair', name: 'repairs' },
    { class: 'String', name: 'vetNotes', readPermissionRequired: true }
  ],

  actions: [
    {
      name: 'close',
      label: 'Close the barn',
      isAvailable: function(state) { return state === this.BarnState.OPEN; },
      confirmationRequired: function() { return true; },
      code: function() { this.state = this.BarnState.CLOSED; },
      swiftCode: 'data.state = .CLOSED'
    },
    {
      name: 'open',
      label: 'Open the barn',
      isAvailable: function(state) { return state === this.BarnState.CLOSED; },
      code: function() { this.state = this.BarnState.OPEN; },
      swiftCode: 'data.state = .OPEN; data.reason = ""'
    },
    {
      name: 'printSign',
      code: function() { window.print(); }
    }
  ],

  methods: [
    function toSummary() { return this.name; }
  ]
});

foam.RELATIONSHIP({
  sourceModel: 'com.example.barns.Barn',
  targetModel: 'com.example.barns.Gate',
  forwardName: 'gates',
  inverseName: 'barnId',
  targetDAOKey: 'gateDAO',
  sourceDAOKey: 'barnDAO',
  oneWay: true
});
```

`src/com/example/barns/pom.js`:

```js
foam.POM({
  name: 'barn',
  projects: [
    { name: 'test/pom',  flags: 'test' }
  ],
  files: [
    { name: 'BarnState', flags: 'js|java' },
    { name: 'Address',   flags: 'js|java' },
    { name: 'Repair',    flags: 'js|java' },
    { name: 'Barn',      flags: 'js|java' },
    { name: 'Gate',      flags: 'js|java' }
  ]
});
```

`ios/barns.js`:

```js
module.exports = {
  folder: 'Barns/Model',
  models: [
    'com.example.barns.Barn',
    'com.example.barns.Gate',
    // for the menu that the app has in memory. With a server it is not needed
    { id: 'foam.core.menu.Menu', only: [ 'id', 'label', 'handler' ] }
  ],
  daos: [ 'barnDAO', { name: 'gateDAO', of: 'com.example.barns.Gate' } ],
  services: [],
  themes: [],
  colors: []
};
```

`ios/Barns/BarnsApp.swift`:

```swift
import Foam
import FoamUI
import SwiftUI

@main
struct BarnsApp: App {
  private let x = Context(box: farm, models: Context.served)

  var body: some Scene {
    WindowGroup {
      TabView {
        Tab("Barns", systemImage: "house") { NavigationStack { DAOController(x: x, daoKey: "barnDAO", title: "Barns") } }
        Tab("Gates", systemImage: "door.left.hand.closed") { NavigationStack { DAOController(x: x, daoKey: "gateDAO", title: "Gates") } }
      }
    }
  }
}

/// Barns and gates in memory, for a first look with no server.
let farm = MemoryBox([
  "barnDAO": [
    Barn {
      $0.id = "1"; $0.name = "North barn"; $0.town = "Souris"; $0.stalls = 12; $0.horses = 9
      $0.address = Address { $0.street = "12 Shore Road"; $0.postalCode = "C0A 2B0" }
      $0.repairs = [Repair { $0.what = "New roof" }]
    },
    Barn { $0.id = "2"; $0.name = "Old barn"; $0.town = "Montague"; $0.stalls = 6; $0.state = .CLOSED; $0.reason = "The roof leaks." }
  ],
  "gateDAO": [
    Gate { $0.id = "1"; $0.name = "Main gate"; $0.width = 4.2; $0.barnId = "1" },
    Gate { $0.id = "2"; $0.name = "Side gate"; $0.width = 1.1; $0.barnId = "1" }
  ],
  // the menu of the gates, as in a menus.jrl
  "menuDAO": [
    Menu {
      $0.id = "gates"; $0.label = "Gates"
      $0.handler = ["class": "foam.core.menu.DAOMenu2", "config": ["daoKey": "gateDAO"]]
    }
  ]
])
```

```sh
node foam3/tools/build.js -TSwift --swift-config:ios/barns.js --swift
(cd ios && xcodegen)
(cd ios && xcodebuild -project Barns.xcodeproj -scheme Barns -destination 'platform=iOS Simulator,name=barns' -derivedDataPath build -quiet build)
xcrun simctl install barns ios/build/Build/Products/Debug-iphonesimulator/Barns.app
xcrun simctl launch --terminate-running-process barns com.example.Barns
```

### A model that the phone cannot follow

This silo has seven of the reasons in it. Try it to see what the build says.

`src/com/example/barns/Silo.js`:

```js
foam.CLASS({
  package: 'com.example.barns',
  name: 'Silo',

  imports: [ 'barnDAO' ],

  properties: [
    { class: 'String', name: 'id' },
    { class: 'String', name: 'name' },
    { class: 'Boolean', name: 'open', transient: true },
    { class: 'String', name: 'seal', visibility: function(open) { return open ? foam.u2.DisplayMode.HIDDEN : foam.u2.DisplayMode.RW; } },
    { class: 'Double', name: 'price', visibility: async function(name) { return foam.u2.DisplayMode.RW; } },
    { class: 'Int', name: 'barns', expression: function(name) { return this.barnDAO.select(); } },
    { class: 'String', name: 'sign', expression: function(sign) { return sign + '!'; } }
  ],

  actions: [
    { name: 'sell', availablePermissions: [ 'silo.sell' ], code: function() { this.name = 'Sold'; }, swiftCode: 'data.name = "Sold"' },
    { name: 'weigh', code: function() { this.name = 'Weighed'; } }
  ]
});

foam.RELATIONSHIP({
  sourceModel: 'com.example.barns.Silo',
  targetModel: 'com.example.barns.Gate',
  forwardName: 'hatches',
  inverseName: 'barnId',
  targetDAOKey: 'hatchDAO',
  oneWay: true
});
```

`src/com/example/barns/pom.js`:

```js
foam.POM({
  name: 'barn',
  projects: [
    { name: 'test/pom',  flags: 'test' }
  ],
  files: [
    { name: 'BarnState', flags: 'js|java' },
    { name: 'Address',   flags: 'js|java' },
    { name: 'Repair',    flags: 'js|java' },
    { name: 'Barn',      flags: 'js|java' },
    { name: 'Gate',      flags: 'js|java' },
    { name: 'Silo',      flags: 'js' }
  ]
});
```

`ios/silo.js`:

```js
module.exports = {
  folder: '../build/silo',
  models: [ 'com.example.barns.Silo', 'com.example.barns.Gate' ],
  daos: [ { name: 'siloDAO', of: 'com.example.barns.Silo' } ],
  services: [],
  themes: [],
  colors: []
};
```

```sh
node foam3/tools/build.js -TSwift --swift-config:ios/silo.js --swift
```

Between the other lines of the build stand these:

```text
[Swift] com.example.barns.Silo.seal.visibility: the phone cannot run this function, because it reads the property `open`, which the phone does not have (it is transient, or the app's `only` list leaves it out)
[Swift] com.example.barns.Silo.price.visibility: the phone cannot run this function, because it is async
[Swift] com.example.barns.Silo.barns.expression: the phone cannot run this function, because it uses com.example.barns.Silo.prototype.barnDAO
[Swift] com.example.barns.Silo.sign.expression: the phone cannot run this function, because it reads itself
[Swift] com.example.barns.Silo.sell: not generated, because it needs a permission
[Swift] com.example.barns.Silo.weigh: not generated, because it has no swiftCode
[Swift] com.example.barns.Silo.hatches: not generated, because the app's config file lists no hatchDAO
```

## Where to go next

- [A first iPhone app from a FOAM model](#flow_/SwiftFirstApp?flowMode=PRESENTATION): make the app that this page builds on.
- [DAOs on the phone](#flow_/SwiftDAOs?flowMode=PRESENTATION): a cache that also works with no connection, and a rule of your own.
- [How the Swift support works inside](#flow_/SwiftInside?flowMode=PRESENTATION): the maker, the functions of the model on the phone, and the tests.
