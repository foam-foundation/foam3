<flow name="FOAMMinusMinus" category="DOC/GUIDE" spid="foam"/>
# FOAM-- (Minus Minus)

A living inventory of FOAM3 slimming opportunities: deprecated classes, replaced subsystems, dead shims, and long-horizon removals. Organized by readiness so engineering effort can be triaged.

---

## Tier 1 — Remove Now

Replacement exists and is stable. These can be deleted as soon as all callers in downstream apps are migrated.

### Whole Subsystems

| What | Replacement | Notes |
|------|-------------|-------|
| **MQL** (FOAM query language) | **AQL** | AQL is the current query language. MQL parser and related classes are dead code. `dao/FilteredBySubjectDAO.js` still uses `MQLExpr`; migrate it first. |
| **CRUNCH** (capability/permission framework) | — | Remove entirely; the Modules system supersedes it. Takes `deprecatedCapabilityJunctionDAO` and `Capability.isDeprecated` with it. |
| **`foam.classloader`** package | `foam.apploader` | The TODO in `foam/apploader/ClassLoader.js` header says "Remove foam.classloader classes"; the package is in no pom. |
| **Comics v1, v2** (`foam.comics`, `foam.comics.v2`) | **Comics v3** (`foam.comics.v3`) | v3 DAOBrowser/DAOController is the current path. |
| **Old `SearchManager`(s)** (`foam.u2.search.*`) | **`foam.u2.filter.FilterController`** | `ReciprocalSearch` and `SimpleSearch` still reference the old managers. |
| **JSON2** | Standard JSON / FObjectParser | No active users; old serialization format. |
| **FON** (`foam/parsers/FON.js`) | — | FOAM Object Notation parser; superseded. |
| **Reflow Standard & Advanced Prompts** | Auto Prompt | Auto replaces both prompt modes; Standard and Advanced can be removed. |
| **Swift** (`foam/swift/`, `swift*:` model attributes) | — | Not in any pom. Also leaves ~300 `swiftType`/`swiftCode`-style lines across ~75 models and `flags: ['swift']` requires (e.g. `box/HTTPBox.js`). |
| **`foam/android/`, `foam/typescript/`, `foam/web/`, `foam/tools/`** | — | Not in any pom and not referenced elsewhere. |
| **`DeletedAware` / `DeletedAwareDAO`** | `LifecycleAware` / `LifecycleAwareDAO` | Marked DEPRECATED; no users besides their own test. |
| **`SMTPConfig`** | — | Empty stub documented "Deprecated and removed."; only its pom entry remains. |

### Individual Classes

| Class | Replacement |
|-------|-------------|
| `foam.u2.ViewFactory` | `ViewSpec` — warns on construction |
| `foam.u2.view.DualView` | `foam.u2.MultiView` — the `deprecated:` line is commented out; still used by `reflow/Flow.js`, `reflow/DAOPrompt.js` and `dig/DIG.js` |
| `foam.u2.view.ReciprocalSearch` | `foam.u2.filter.FilterView` |
| `foam.u2.view.SimpleSearch` | `foam.u2.filter.FilterView` |
| `foam.u2.TableView` (shim only) | `foam.u2.table.TableView` — shim logs deprecation warning |
| `foam.util.Emails.EmailsUtility` (Java) | `emailMessageDAO` directly — `@Deprecated` on the class |
| `foam.u2.DetailView` | `SectionedDetailView` / `VerticalDetailView` — `deprecated:` set on the class |
| `foam.core.alarming.AlarmNotificationDAO` (direct Alarm creation) | EventRecords — warns on use; still wired in `alarming/services.jrl` |
| `foam.lib.json.Outputter` (Java) | `JSONFObjectFormatter` — ~15 non-test callers to migrate |
| `CreateWizardletsAgent`, `LoadWizardletsAgent` | Called legacy in `u2/crunch/CrunchController.js` |
| `foam.u2.view.TableCellFormatter` | Current formatter in `foam.u2.table` |
| **`DAOMenu`** | `DAOMenu2` |
| **`ScriptMenu`** | Not used. |

### Deprecated Properties and Methods (Shims)

These are backward-compat shims on otherwise current models. Safe to remove once downstream callers are updated.

| Model | Member | Replacement |
|-------|--------|-------------|
| `foam.core.auth.User` | `enabled` property, `deprecatedInformation` section | `lifecycleState`; the section also goes from `FirebasePushService` and the locales |
| `foam.core.controller.ApplicationController` | `user`, `agent` getters | `subject.user`, `subject.realUser` — warns on use |
| `foam.core.boot.Boot` (Java) | `x.get("user")`, `x.get("agent")` | `Subject.getUser()`, `Subject.getRealUser()` — warns on use |
| `foam.core.security.KeyStoreManager` | `loadKey`, `loadKey_`, `storeKey`, `storeKey_` | Vault base64 + `KeyStoreAware.resolveKeyStore`; no callers |
| `foam.core.http.csp.CSPFilter` | `CONTENT_SECURITY_POLICY` initParameters key | Marked deprecated |
| `foam.core.reflow.Block` | `border`, `borderClass` | Style configurator |
| `foam.core.reflow.GroupByDAOAgent` | group limit | `topN` |
| Reflow `Dashboard*DAOAgent`s | flat-format setter shims | `displaySink` |
| `foam.lang.Listener` | `mergeDelay` | `delay` (alias; ~49 callers) |
| `foam.lang.Argument` | `of` | Warns on use |
| `foam.dao.SequenceNumberDAO` | direct constructor | Builder — warns on use |
| `foam.dao.ProxyDAO` | `topics: ['on']` | TODO in source: remove when users are updated |
| `foam.u2.Element` | `addClasses()` | `addClass(a, b, …)` — 3 callers |
| `foam.u2.Element` | `select({return E})`, `onload.sub()` | `start()` in the select body — U2→U3 port shims, warn on use |
| CSS blocks | `^` class shorthand | `<<` (~57 `^` uses left) |
| `foam.u2.TableView` | `properties` | `columns` — warns on use |
| `foam.u2.view.ChoiceView` | `label`, `header` | Marked DEPRECATED |
| `foam.u2.stack.StackBlock` | `shouldResetBreadcrumbs` | Marked DEPRECATED |
| `FSMViewRefinement` | `customViewClass` | `view` |
| `foam.u2.wizard.wizardlet.Wizardlet` | `createView` | `WizardletSection.createView` |
| `foam.core.crunch.Capability` | `enabled` property | `lifecycleState` |
| `foam.core.alarming.AlarmConfig` | `alertGroup`, `alertUser`, `sendEmail` properties | Notification system |
| `foam.core.cron.CronSchedule` | `hour`, `month`, `dayOfWeek`, `dayOfMonth` | `hours`, `monthsOfYear`, `daysOfWeek`, `daysOfMonth` |
| `foam.dao.EasyDAO` | `approvableAwareEnabled` property | `approvableAware` |
| `foam.dao.ArraySink` | `.a` property | `.array` |
| `foam.core.dig.DIG` | `cSpecName` property | `daoKey` (setter already redirects) |
| `foam.u2.view.MultiChoiceView` | `columns` property | `numberColumns` |
| `foam.lang.Slot` | `link()` method | `linkFrom()` — warns on call |
| `foam.graphics.CView` | `removeChild()` method | `remove()` |
| `foam.graphics.CView` | `addChildren()` method | `add()` |

### Deprecated Wizard/Flow Properties (`deprecated: true` in model)

| Model | Property |
|-------|----------|
| `StepWizardConfig` | `wizardView` |
| `ConfigureFlowAgent` | `pushView`, `popView` |
| `WizardController` | `submitted` |

### One-time Migrations

| Where | What |
|-------|------|
| `foam.core.approval.ApprovalRequest` | Code marked "remove after migration script is run", and the `classificationEnum` path |

---

## Tier 2 — Replace When Ready

Replacement is planned but not yet complete or not yet ported to foam3.

| What | Replacement | Blocker |
|------|-------------|---------|
| **`UserAndGroupAuthService`** | Modules system | Modules must be ported to foam3 first |
| **FScript** | AScript | AScript must reach feature parity with FScript first |
| **DIG** | `MCPWebAgent` + `DownloadWebAgent` | Replacements must cover all DIG use cases first; `DownloadWebAgent` does not exist yet |

---

## Tier 3 — Long-horizon

Aspirational. Replacement direction is known but the successor isn't ready.

| What | Replacement | Notes |
|------|-------------|-------|
| **`ApplicationController`** | ZAC | ZAC is not production-ready; no timeline |

---

## How to Use This Doc

1. **Pick a Tier 1 item.** Grep for usages in all downstream apps. If the class or property has no live callers, delete it. If it has callers, migrate them first.
2. **Don't remove shims in place** — removing a shim is only safe after all callsites are migrated. The shim's deprecation warning is your callsite finder.
3. **Tier 2 items unblock when their prerequisite lands.** Watch for the Modules port to foam3 before touching `UserAndGroupAuthService`.
4. **Tier 3 items are not actionable yet.** Don't refactor code toward a successor that doesn't exist.
5. **When something is fully removed, delete it from this list** — a stale entry is worse than no entry.
