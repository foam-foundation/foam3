<flow name="Tools" category="DOC/GUIDE" spid="foam" description="One-page list of FOAM3's developer tools: what each one is for and the command that runs it, with a link to its full guide." keywords="tools,lsp,mcp,live reload,debugging,testing,skills,knowledge"/>

# Tools

The developer tools that come with foam3. Each entry says what the tool is for and how to start it, and links to its full guide. Every command runs from an app's root folder, the one that holds `foam3/`.

## Editor and agent support

**Language server (LSP and MCP).** Completion, hover, go to definition, find references and warnings for `foam.CLASS` files and `.jrl` journals, in your editor or in a coding agent. It lives in its own repo, [FOAM-LSP](https://github.com/foam-foundation/FOAM-LSP), cloned into `~/.foam/lsp`. Guide: [LSP](LSP.md).

```bash
./build.sh lsp-install               # asks which editors and agents to set up
node ~/.foam/lsp/bin/lsp-start.js    # any other LSP client, over stdio
```

**Translations from a local model.** The language server can also translate. With a model such as `translategemma:4b` running in Ollama or LM Studio, it fills in a missing translation for each configured language, and translates a hardcoded string while it moves it to `messages:`. With no model running, those actions just don't appear. Setup and settings: the FOAM-LSP `README.md`, section "i18n Translation".

```bash
ollama pull translategemma:4b
ollama serve                         # the language server finds it on 127.0.0.1:11434
```

**Agent skills.** Instructions for coding agents, written once in `foam3/.claude/skills/` and picked up by every app that uses foam3. Each skill covers one job:

- `foam-model-builder`, `foam-view-builder`, `foam-feature-wiring`: write models, views, and the wiring between them
- `foam-design-patterns`: the patterns to follow before changing any FOAM code
- `foam-test-builder`, `foam-benchmark-builder`: write and run tests and timings
- `foam-screenshot-builder`: before and after screenshots of a UI change
- `browser-script`: scripts for the browser console of a running app
- `i18n`: find and fix text that can't be translated

How apps pick them up: `foam3/.claude/skills/README.md`.

## Running and debugging

**Live reload.** Save a `.js` file and the open page updates without a reload. Guide: [LiveReload](LiveReload.md).

```bash
./build.sh -l
```

**Java hot swap.** Change Java and see it in the running server without a restart (JetBrains Runtime needed). It is not in the default tooling: add `-T+HotSwap`. Get the JetBrains Runtime once with `installJbr` (into `~/jbr`, which `--hot-swap` then uses), start with `--hot-swap`, then run the same line with `--swap`. Guide: [Build](Build.md), "Options and Tasks of interest".

```bash
./build.sh -T+HotSwap installJbr              # once: download the JetBrains Runtime into ~/jbr
./build.sh -T+HotSwap --hot-swap              # start
./build.sh -T+HotSwap --hot-swap --swap       # after a Java edit
```

**Edit a running server (`--watch`).** One command builds, starts the server and keeps it current while you edit: a saved view reaches the browser, saved Java is swapped in. What cannot load (a new static field, a changed constant, a journal, a `pom.js` under `deployment/` or one that declares `javaDependencies`) says `restart needed (why)` in the terminal and in a banner in the page, with the command to copy and a **Restart server** button (admins only). A build error shows the same way, until the next good build. Same JetBrains Runtime as above. What reloads and what needs a restart, change by change: [LiveReload.md](LiveReload.md#with---watch-what-reloads-and-what-needs-a-restart).

```bash
./build.sh -T+HotSwap --watch                  # watching: save a file to reload; r swap, R restart, q quit
```

Every key is also a command, so an agent or a script with no terminal can drive it. Start the watch in the background with no keyboard (`./build.sh -T+HotSwap --watch < /dev/null &`; a background job that reads the terminal is stopped by the shell), then:

| Key | Command | What it does |
|---|---|---|
| `r` | `./build.sh -T+HotSwap --swap` | Swaps now and prints the result line; the exit code is the swap's (0 swapped, 1 build failed, 2 restart needed). |
| `R` | `./build.sh -T+HotSwap hotRestart` | Restarts the server and waits until it answers. |
| `q` | `./build.sh -T+HotSwap stopWatch` | Stops the watch and its server. |
| | `./build.sh -T+HotSwap swapStatus` | The last result and `restart needed: yes/no`; exit 0, 2 when a restart is needed, 1 when no watch runs. |

Commands reach the loop through files in `build/swap/ask/` (no network port). A watch killed with `-9` leaves no loop: `--swap` then builds and swaps by itself, and says so. Guide: [Build](Build.md), `--watch`.

`--watch` assumes plain http on the `-W` port; it is not tested over https. `hotRestart` (and `R`) checks that the server is back with plain http on that port, so a server with `enableHttps` makes it wait 3 minutes and then report a timeout.

**Debugging.** Chrome DevTools for the browser side, and a Java debugger on port 8000 for the server. Guide: [Debugging](Debugging.md). To count how many instances of a class were created, or which classes were used at all, see [DebuggingCountAndUsed](DebuggingCountAndUsed.md).

```bash
./build.sh -d
```

**Tests.** Guide: [Testing](Testing.md).

```bash
./build.sh run-tests                 # every client and server test
./build.sh run-tests:MyTest,OtherTest
node ~/.foam/lsp/test/run.js         # the language server's tests
```

**Grammar check.** Finds mistakes in `foam.parse` grammars that the parser only shows at run time, or never, without parsing anything. It prints one line per finding and exits 1 on an error. Guide: [Checking a Grammar](foam_parsers_doc.md#checking-a-grammar).

```bash
node foam3/tools/lintGrammars.js
```

## Building

**Build.** `./build.sh` drives the whole build. Guide: [Build](Build.md), and [POM](POM.md) for the `pom.js` files it reads. `./build.sh --help` lists every flag.

## Updating code

**Switch `^` to `<<` in CSS.** FOAM is retiring `^`, the class shorthand in `css:` values, in favour of `<<`. `tools/portCSSSelf.js` switches an app's own code; without `--write` it only reports. `--help` lists what it leaves for a check by hand.

```bash
node foam3/tools/portCSSSelf.js src            # report what would change
node foam3/tools/portCSSSelf.js --write src    # switch
node foam3/tools/portCSSSelf.js --check src    # for CI: exits 3 if any '^' is left
```
