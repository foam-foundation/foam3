# Live Reload

Save a `.js` file while the app is open in the browser and the page picks the edit up without a reload. A `css:` edit restyles what is on screen. A code edit rebuilds that class's on-screen instances in place. Page scroll position, the open menu and property-bound edits stay.

Source runs only. A jar build never loads it.

For the basics of how a class is defined and rendered, start with [U3.md](U3.md) and [Build.md](Build.md). This guide covers what live reload gives you, what it cannot do, and what it costs. To keep the server's Java current as well, run it under `--watch`: [With `--watch`](#with---watch-what-reloads-and-what-needs-a-restart).

---

## Turn it on

```bash
./build.sh -l                # build, run, and watch the .js files under the project root
./build.sh -l -W9090         # same, on another port; combines with every other flag
```

`-l` adds the `live` deployment journal (`tools/JavaTooling.js:80`). That journal registers two services (`deployment/live/services.jrl`):

- `sourceChangeDAO`, an in-memory DAO served to the browser with remote listener support;
- `sourceWatcher`, the server-side poller that writes into it.

Without `-l` neither exists, and the browser side stays off: `foam.u2.ViewReloader` is built only under the `dev` flag (which only a source run sets) or in a test build (`dev&web|web&test` in `src/foam/u2/pom.js`), so a production `foam-bin` has no such class, and `ApplicationController.onClientLoad` creates it (through `foam.u2.LiveReload`) only when the class exists and the client has `sourceChangeDAO`.

## What you see

One console line per saved file:

```
[reload] /src/foam/u2/tag/Card.js: 0 class(es) redefined, 1 stylesheet(s) swapped, 0 view(s) rebuilt
[reload] /src/foam/u2/tag/Card.js: 1 class(es) redefined, 0 stylesheet(s) swapped, 9 view(s) rebuilt
[reload] /src/foam/u2/tag/Card.js: 0 class(es) redefined, 0 stylesheet(s) swapped, 0 view(s) rebuilt, 1 unchanged
[reload] /src/foam/lang/Slot.js: 1 class(es) redefined, 0 stylesheet(s) swapped, 0 view(s) rebuilt. Reload the page: foam.lang.Slot is a boot class
```

| Count | Meaning |
|---|---|
| `class(es) redefined` | Classes re-run and re-registered, including every subclass of an edited class. A css-only edit is not counted here: its old class object stays registered and only its style text changes. |
| `stylesheet(s) swapped` | Classes whose file changed in `css:` and nothing else. The new text goes onto the class's existing css axiom and every installed `<style>` block on the page is re-expanded from its axiom, the same walk a theme change runs. |
| `view(s) rebuilt` | On-screen instances of the redefined classes that were replaced by a fresh instance. |
| `N unchanged` | Classes whose model is byte-for-byte what was loaded: a formatter run, or a save of an unchanged buffer. The old class stays registered and nothing is rebuilt. |
| `Reload the page: ...` | The edit reached the page only partly. Each hint names why. |

`0 view(s) rebuilt` with no hint means no instance of that class is on screen, in the main page or in an open popup.

The page shows the same outcome, one notice per file (`ViewReloader.tell`, shown by `foam.u2.DevNoticeListener`, which the `live` journal adds):

- views rebuilt or styles swapped: a toast that fades, such as `Card.js: 9 view(s) rebuilt` or `Card.js: styles swapped`;
- any hint: a blue banner, `Card.js: reload the page to see this change.` and the hints, with a **Reload page** button;
- a file that did not load: a red banner with the browser's error, such as `line 184: SyntaxError: Unexpected token ','`.

The next clean save of the same file removes its banner.

A save that reports `no loaded class came from this file` means the browser never loaded that file, so there is nothing to swap.

## What a rebuild keeps and what it drops

A rebuilt instance is a fresh `create()` of the new class, with the old instance's property values linked in by slot, then swapped into the parent with `Element.replaceChild` (`ViewReloader.replace`).

Kept:

- every property the old instance set, or whose factory already ran, linked two-way so a `data$` binding still reaches the original object, and `shown`, so a hidden view stays hidden and a parent's `show(slot)` still reaches it;
- CSS classes and inline styles the parent put on the node, such as a grid column a dashboard assigns per widget;
- HTML attributes other than `class`, `style` and `id`.

Dropped:

- DOM focus, scroll position inside the element, and text typed into an `<input>` that is not bound to a property;
- listeners another view attached with `.on(...)` from outside the class's own `render()`;
- an `id` set with `setID()`;
- a CSS class the edit removed from `render()`, until the next page reload.

The old instance is kept alive off-screen as the relay between the new one and its data. Each save of the same file adds one more relay. Reload the page when a long session gets slow.

## When a page reload is still needed

The console hint names each case:

| Hint | Why |
|---|---|
| `the file defines a foam.SCRIPT` | A `foam.SCRIPT` runs once at load. Re-running the file runs it again, and the reloader has no way to undo the first run. |
| `<id> is a boot class` | `foam.lang.*` classes are what every other class is built from. Redefining one leaves the rest built on the old one. |
| `N instance(s) render through a SlotNode` | `this.add(someSlot)` and `this.add(this.slot(...))` wrap the slot in a `SlotNode` (`Element.add_`), and `SlotNode.update` swaps the rendered value into the DOM directly, outside the parent's `childNodes`, so the instance has no slot to be swapped into. It is counted and left as is. A `dynamic()` block is a `FunctionNode` whose children are ordinary `childNodes`, so views inside it are rebuilt normally. |
| `N instance(s) are a root themselves` | The edited class is the application controller's own, or an open popup's: the instance has no parent to swap it into. Its children were still walked. |
| `the file holds only refinements` | The refinement re-ran and patched its target class, so new instances see it, but instances already on screen were not rebuilt: `cascade` follows `extends`, not `refines`, since a refinement of `foam.u2.Element` would mean rebuilding the whole page. |
| `N class(es) mix this in` | Same for a mixin: the mixing classes were not rebuilt. |
| `<ids> changed; screens already open still show the old version` | The file defines a model, not a view. New instances use the new class, but a table or detail view already on screen holds the old class in its `of`, and so does the client DAO; only views are rebuilt. |
| `<id> stylesheet count changed` | Adding the first `css:` block, or removing the last one, leaves nothing to rewrite in place. |

Cases without a hint:

- **CSS token values.** A token expands to its literal value when a stylesheet is installed (`foam.CSS.replaceTokens`). Editing the token's own definition rewrites nothing that already inlined the old value.
- **A file that throws while loading.** A syntax error, or a runtime throw inside `foam.CLASS`, restores the old classes, logs `failed, old classes restored` and shows the red banner. A `<script>` tag still fires `load` after a syntax error, so `ViewReloader.load` listens on `window` for its own file's `error` event and reports that line, not a later `Cannot read ... 'model_'`. An editor that writes the file in two steps produces one of these per save; the next save reloads it. Fix the file and save again; if the page is left in a mixed state, reload it.
- **A file saved while no tab was open.** Every file under `/*` is served `immutable` (`src/services.jrl:73`), and the reloader loads `<path>?t=...`, another URL. So `reload_` first fetches the plain path with `cache: 'reload'`, which gives the next page reload the new file. A save that no open tab saw has no such fetch: reload once with the cache skipped (cmd+shift+R).
- **Many files at once.** A `git checkout` that touches 300 `.js` files is 300 puts, and every open tab loads and rebuilds them one after another. Reload the page instead of waiting. A cap, if one is ever added, is client-side: `reload()` chains onto a busy `queue_`, so a count of puts arriving while the chain is non-empty is all it needs, no second message from the server.

## How it works

```
SourceWatcher (server)          sourceChangeDAO          ViewReloader (browser)
stat every known .js / 500ms -> put SourceChange{id} -> WebSocket put
walk the tree / 30s                                  -> <script src=path?t=...>
                                                     -> css-only: rewrite <style>
                                                     -> else: cascade subclasses,
                                                        refinements, rebuild views
```

- `foam.core.fs.SourceWatcher` is a `foam.core.fs.PollingWatcher`: a stat of the known files every `pollInterval` (500 ms) and a full tree walk every `rescanInterval` (30 s) to pick up new and deleted files (`src/foam/core/fs/PollingWatcher.js`). It watches `core.webroot`, which the build sets to the project root for source runs (`tools/JavaTooling.js:22`). It skips `build` and `node_modules` (`SourceWatcher.skipDirs`), and the walk never enters a directory whose name starts with a dot (`PollingWatcher.scan`). A polled tree is watched in place: `PollingWatcher.postCleanup` deletes nothing, where the base `Watcher` deletes each request file it handled.
- The `SourceChange.id` is the webroot-relative path with a leading slash. That is also the URL the browser loaded the file from, so the reloader matches it against `Model.source` with no lookup table (`src/foam/core/fs/SourceChange.js:11-15`). Every put reaches every listener, so a second save of the same file needs no timestamp to be seen.
- Both DAOs are served to the browser with `"cache":false` in their client spec (`deployment/live/services.jrl`). A client `EasyDAO` otherwise gets `cache: true` and select and find caches (`src/foam/core/client/ClientBuilder.js:248`). With them, one saved file reached the reloader two or three times, and a page that read the current banner could get an old one.
- `foam.u2.ViewReloader.reload_` clears the file's classes from the context cache and re-runs the file as a `<script>` tag. A css-only edit moves the new css text onto the old class's axioms and lets `CSS.reloadStyles` rewrite the installed blocks. Any other edit rebuilds every `foam.USED` subclass parents-first, re-applies refinements from other files, and replaces on-screen instances (`src/foam/u2/ViewReloader.js`). Two rapid saves run one after the other through a promise chain, never at once.
- Instances are looked for under every Element loaded as a root of its own: the application controller, and any `Popup` or `ModalOverlay` open beside it on `document.body`. The reloader creates `document.u2Roots` when it starts; from then on `Element.load()` adds a parentless Element to it and `detach()` removes it (`src/foam/u2/Element2.js`). A build without the reloader never creates the set, so it holds nothing in production.

A stat poll instead of `java.nio.WatchService` because on macOS `WatchService` polls every registered directory. One-off measurements on a tree of 3,522 directories and 5,725 `.js` files, each a 60 s sample of an idle server:

| 60 s window | Share of one core |
|---|---|
| `WatchService` on every directory | 14.2% |
| Stat of the known files every 500 ms | 4.1% |
| Server idle, `-l` off / on | 0.7% / 5.4% |

Only the stat row has a repeatable producer: `SourceWatcherBenchmark` times one poll tick over the current tree, and one tick's share of a core at the default interval is `(1000 / ops) / 500`. The other two rows were read off a process monitor.

## With `--watch`: what reloads and what needs a restart

`./build.sh -T+HotSwap --watch` runs live reload and Java hot swap together: each save reaches open pages as above, and a `--swap` build swaps the changed Java into the running server ([Tools.md](Tools.md), "Edit a running server"). `-l` alone reloads the browser only: after a model edit the browser has the new class and the server the old one, until a restart.

Measured on an app's source run on the JetBrains Runtime 25, each change saved and checked in Chrome:

| Saved change | Page | Server (watch terminal) |
|---|---|---|
| A view: `render()`, a new method, `css:` | rebuilt in place, or styles swapped; a toast | `nothing to swap` |
| A model: `label`, `help`, `value`, `adapt`, `postSet`, `validateObj`, `visibility`, an action, `tableColumns` | the class is redefined; screens already open: blue banner, **Reload page** | swapped when its Java changed |
| A model: a new property | as above | swapped, then `restart needed (new or removed static fields in <class>)`: the property's constant is a static field |
| A model: `javaGetter`, `javaPreSet`, `javaPostSet`, `javaFactory`, a `javaCode` body, a new Java method | | swapped, live at once |
| A model message, or any `static final` value | the new text | `restart needed (static values changed in <class>)`: the static initializer does not run again |
| A hand-written `.java`: a method body, a new method or static method | | `swapped 1 classes in 3.4 s (Java only)`, live at once |
| A hand-written `.java`: a new static field | | `restart needed (new or removed static fields in <class>)` |
| A new file, listed in a source `pom.js` | | a swap build; the new class loads on first use |
| A `.js` syntax error, or a `.java` compile error | red banner: `build failed, nothing swapped: <file>:<line>: ...` | the same line; the next good build removes the banner |
| A swap that cannot attach, whose helper fails, or that times out | red banner with the swap's last line | the same; the next good build removes the banner |
| A `pom.js` under `deployment/`, a `pom.js` that declares `javaDependencies`, or any `.jrl` | | `restart needed (pom.js or a journal changed)`: a new jar is not on the running server's classpath |

The loop's notices reach the page through `devNoticeDAO` (`foam.core.fs.DevNoticeWatcher` reads the files the loop writes into `build/swap/notices/`). Their kind sets the look:

| Kind | Shown as | Button |
|---|---|---|
| Restart needed | amber banner | **Restart server** |
| Error | red banner | |
| Reload the page | blue banner | **Reload page** |
| Info | a toast that fades | |

A restart-needed banner also shows the command to copy, for a terminal or an agent. A banner stays until another one replaces it or it is closed; a closed one stays closed when the page reconnects. A good build removes an error but leaves a restart-needed banner, since the restart is still due. A restart removes them all. The DAO keeps the current banner, so a page opened later, or one that reconnects, reads it.

**Restart server** is offered only to a user who holds the `watchloop.restart` permission, which only admins hold (`availablePermissions` on `DevNotice.restart`). It calls `watchLoopService.restart()`, which checks the same permission, refuses when no live watch loop runs this server, and asks the loop the way `hotRestart` does, with a request file in `build/swap/ask/`. The loop stops the server as soon as it reads the file, often before the call's answer is sent, so the page starts waiting as it asks: until `/service/health` has stopped answering and answers 200 again, then it reloads. A refusal answers with its reason, shown in a red banner. The reload is what gives a `pom.js` or journal change fresh client state. A server not back within three minutes failed to restart; the page stays and says so in a red banner, and the watch terminal says why.

Known limits:

- An app that keeps sessions in memory signs every tab out on a restart; sign in again. foam3's own sessions are journaled, so its tabs stay signed in.
- A tab that signs in without a page load gets no live reload or notices until its next page load.
- `/service/health` answers 200 as soon as the instance is UP, and the default `Health` is UP from the start. An app whose services finish starting later should report MAINT until they do ([Health.md](../../src/foam/core/app/Health.md)); otherwise the page can reload too early and come up blank. Reload it again.
- Every `.js` save runs a full swap build, 17 to 38 s on a large app, even when only a view changed. The page is already updated by then.

## Tune the watcher

The poller's knobs are properties on `SourceWatcher`, so an app overrides them by redefining the `sourceWatcher` CSpec in a journal that loads after `live`:

```
p({
  "class":"foam.core.boot.CSpec",
  "name":"sourceWatcher",
  "lazy":false,
  "service": {
    "class": "foam.core.fs.SourceWatcher",
    "skipDirs": [ "build", "node_modules", "docs" ],
    "pollInterval": 1000,
    "rescanInterval": 60000
  }
})
```

A large checkout with extra top-level directories that hold `.js` files is the usual reason: every file the walk finds is stat'ed on every tick, and every one that changes is pushed to every open tab. Dot-directories are skipped without being listed.

## Tests

```bash
./build.sh server-tests:WatcherTest              # poll loop, rescan, skipDirs, WatchService path
./build.sh server-tests:SourceWatcherTest        # a changed .js becomes a SourceChange; off without core.webroot
./build.sh client-tests:ViewReloaderTest         # path lookup, css-only detection, cascade, in-place rebuild, popup roots
./build.sh client-tests:DevNoticeViewTest        # the banner by kind, its buttons, a late page, a reset re-reads
./build.sh server-tests:DevNoticeWatcherTest     # a notice file becomes the current banner; info, error, clear
./build.sh server-tests:ServerWatchLoopServiceTest  # Restart server: the permission, a live loop, the ask file
node tools/tests/testHotSwapLoop.js              # the watch loop: debounce, notices, asks, restarts
node tools/tests/testHotSwap.js                  # the swap helper on a JetBrains Runtime, and its restart rule
```

`SourceWatcherBenchmark` (ticks per second over the current tree) has a `benchmarks.jrl` row in `src/foam/core/fs/test/` but no `BenchmarkRunner` row, and `java-benchmarks` runs only runner rows: `./build.sh java-benchmarks:SourceWatcherBenchmark` runs nothing yet still prints `DONE RUNNING 1 BenchmarkRunners`, because that line counts the ids you passed (`src/foam/core/bench/BenchmarkRunnerScript.js:100-117`). Add a runner row whose `benchmarkId` is `SourceWatcherBenchmark` first; [Benchmarks.md](Benchmarks.md) covers the rows and how to read the result.
