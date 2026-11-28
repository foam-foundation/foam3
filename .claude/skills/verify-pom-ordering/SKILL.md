---
name: verify-pom-ordering
description: Verify effective journal/service load order and trace where a config came from, using the generated build/journals/*.0 files (services.0 for CSpecs). Use when checking POM or -J load ordering, asking why a services.jrl override did or did not win, which services.jrl / deployment a CSpec came from, or the effective value of a property on a DAO for a given build (e.g. "is saf true on this DAO here?", "did my override take effect?", "where does this service get defined?"). Triggers: "pom ordering", "load order", "which override wins", "did my override take effect", "where did this config/service come from", "effective value of X on DAO Y", "services.0".
metadata:
  related: [foam-feature-wiring]
---

# Verify load order and config source via build/journals/*.0

`build/journals/*.0` files (note the **plural** `journals` — `JournalMaker.js`:
`X.builddir + '/journals'`) are regenerated on every build. Each is the **merged,
in-load-order** list of journal entries that actually run — the single source of
truth for "what is effective in this build" and "where did it come from". For
services/CSpecs that file is **`build/journals/services.0`**.

Two mechanics do the work:

1. **A later same-id entry merges onto the earlier object — so the last block that
   *sets* a given field wins, per field.** Entries appear in **load order**; on
   replay a `p()` (and a `c()`) for an id that already exists is applied as an
   **update**, so a field a later block omits keeps its earlier value
   (`doc/guides/Journals.md`, "Replay traps when changing journaled data";
   `src/foam/dao/F3FileJournal.js`). A plain (non-FObject) property is replaced
   wholesale when a later block sets it — e.g. a CSpec's `service`: a later block
   that sets `service` replaces the whole service object, while top-level CSpec
   fields it omits (like `enabled`, `lazy`) keep their earlier values. To read the
   effective config, start from the base block and apply each later same-id block's
   set fields on top; a full-restate override (the common case) simply replaces
   everything.

2. **`copied from` traces the source — once per file, not per block.**
   `JournalMaker` writes `// The following lines were copied from "<path>"` **once
   per source journal**, above that file's first merged line (`addJournalOutput` in
   `tools/JournalMaker.js`). An entry's source is therefore the **nearest
   `copied from` line above it** — search **upward** to it, not just a few lines
   back (a `grep -B<n>` misses an entry deep in a large file).

**Load order = POM + `-J`.** The order entries appear in `*.0` is exactly the order
the POM `projects:` and the run's `-J<dir>` flags caused their journals to load — so
`services.0` *is* the verification of POM/`-J` ordering: a journal that loads later
sits later in the file and its set fields override earlier ones. To test an ordering
hypothesis ("does my override load after the base?"), build and read the positions.

## Recipes

Effective config / does an override win — every definition in load order:
```bash
grep -n '"name":"<serviceName>"' build/journals/services.0
```
Read each matching block **in order** and apply its set fields on top of the earlier
ones; the later block overrides only the fields it sets.

Where a service came from — the **nearest preceding** `copied from` (works for deep
entries, unlike `grep -B<n>`):
```bash
awk -v q='"name":"<serviceName>"' '
  /copied from/ { src = $0; srcn = NR }
  index($0, q)  { print "entry @" NR ": " $0; print "  from @" srcn ": " src }
' build/journals/services.0
```

Effective value of a property (is `saf` on? what `lazy`/`journalName`?): read the
same-id blocks in order and take the **last one that sets** that property — do not
grep scattered `services.jrl` files and guess the override order.

Any other merged journal works the same way: `build/journals/rules.0`,
`build/journals/<dao>.0`, etc.

## Caveats

- **`*.0` is generated — rebuild to see current state.** A POM-only or `-J`-only
  change is not reflected until the next build; a clean generate (`-c`) rebuilds it.
- **This is journal last-sets-wins (runtime config override), a different mechanism
  from genJava value-refinement FIRST-wins** (a compile-time mechanism for
  refinement property values). Don't conflate them.
- A partitioned / directory-backed journal may keep its data under
  `build/journals/<name>_/` rather than a single `.0` file; its CSpec still appears
  in `services.0`.
- Authoring the wiring this verifies (the CSpec contract, DAO-name/`lazy` defaults,
  the POM sub-directory skip rule, test registration) is `foam-feature-wiring`.
