<!-- cspell:ignore runKey jobDAO batchRecordDAO Batchable BEANSHELL JSHELL -->
<flow name="Jobs" category="DOC/GUIDE" spid="foam" description="The kinds of job in foam.core.job (Job, ScriptJob, ShellJob, PythonJob, BatchJob), how to choose and submit one, checkpoints with a run key, suspend and resume, and what survives a restart." keywords="job,BatchJob,ShellJob,ScriptJob,PythonJob,SuspendableJob,Batchable,runKey,checkpoint,knowledge"/>

# Jobs: Long-Running Work on the Server

> **New to FOAM?** Start with the [FOAM Tutorial](../tutorials/foam-tutorial.md) or the [Introduction for Developers](Intro.md).  
> **Builds on:** [FOAM models](../fbe/models.md) · [DAOs](../fbe/dao.md) · [Journal files](JournalFiles.md) · [CORE](CORE.md)  
> **Opens up:** [Dataset Generation](DatasetGeneration.md) · [FOAM-AILab](https://github.com/foam-foundation/FOAM-AILab)  
> You can follow this guide without reading those first — links appear inline where each concept is used. If something is unfamiliar, follow the link and come back.

FOAM has several ways to run work. An action runs when a user clicks it; a
cron job runs on a schedule; a script runs when someone runs it, from Admin →
Scripts; a rule runs when a DAO changes.

None of them fits work that takes a long time, such as an import, a report, a
crawl or a training run. Started from a request, it times out, and the user is
left without knowing how far it got. Such work needs to start in the
background, show its progress while it runs, and, for the longest work, stop
and continue later without starting over.

A **job** does that, the FOAM way: you create a job and put it in the `jobDAO`, a rule action on `jobDAO` hands
each new job to the server's thread pool, which runs it and keeps its status up
to date by updating its record in `jobDAO`. For how that works, see the
[README next to the job code](../../src/foam/core/job/README.md) in
`foam.core.job`.

## A job of your own

`foam.core.job.Job` is an abstract class: it holds what every job has, such as
its status, progress and Output, and leaves the `execute` method for you to
implement with the job's work. A job of your own extends it and implements
`execute` in `javaCode`, since jobs run on the server:

```javascript
foam.CLASS({
  package: 'com.example',
  name: 'ExportJob',
  extends: 'foam.core.job.Job',

  javaImports: [
    'foam.dao.ArraySink',
    'foam.dao.DAO',
    'java.util.List'
  ],

  properties: [
    { class: 'String', name: 'daoKey' }
  ],

  methods: [
    {
      name: 'execute',
      javaCode: `
        List rows = ((ArraySink) ((DAO) x.get(getDaoKey())).select(new ArraySink())).getArray();
        for ( int i = 0 ; i < rows.size() ; i++ ) {
          // ... export rows.get(i) ...
          reportProgress(x, "row " + ( i + 1 ) + " of " + rows.size(), ( i + 1 ) * 100 / rows.size());
        }
        out("Exported " + rows.size() + " rows.");
      `
    }
  ]
});
```

Key points for `execute`; for more, see the
[`Job` model](../../src/foam/core/job/Job.js):

- **`reportProgress(x, statusMsg, progress)`** sets what it is doing now and
  how far along it is, from 0 to 100, and saves the job, so anyone watching it
  sees the change.
- **`out(msg)`** adds a line to the job's Output, the log you see when you open
  the job, such as "Exported 120 rows."
- **To fail the job, throw.** Its status and exception are set for you.

To run it, create the job and put it into `jobDAO`:

```javascript
var job = this.ExportJob.create({ daoKey: 'invoiceDAO' });
await this.jobDAO.put(job);
```

The put triggers the rule on `jobDAO`: its `SubmitJobRuleAction` wraps the job
in a `JobRunner` and queues it on the server's thread pool, which runs it when
a thread is free. You can see the job's status by navigating to `jobDAO` and
opening the job's record.

To watch its progress from your own code, wrap the job in
`foam.core.job.Jobs.poll`. It puts the job into `jobDAO` for you, then reads
its status every second until the job has completed or failed:

```javascript
var job      = this.ExportJob.create({ daoKey: 'invoiceDAO' });
var finished = await foam.core.job.Jobs.poll(this.__subContext__, job,
  status => console.log(status.statusMsg, status.progress));
```

`jobDAO` isn't saved to disk, but it keeps every job in memory while the
server runs, until a daily cleanup removes finished jobs older than a day. A job that
holds a large result, such as the exported rows, holds that memory too. So once
your code has what it needs from a finished job, remove it:

```javascript
await this.jobDAO.remove(finished);
```

More on writing and polling a job is in the
[README next to the job code](../../src/foam/core/job/README.md).

## Jobs ready to use

FOAM comes with a few special kinds of jobs. Each extends `Job`, as the sample
`ExportJob` above does, and implements `execute` for one common kind of work:

| Job | Runs | Suspend |
|---|---|---|
| `ScriptJob` | BeanShell or JShell `code` | no |
| `ShellJob` | a shell `script` in a subprocess: `node`, `git`, any command | no |
| `PythonJob` | a Python module, through `uv`, with its requirements | yes |
| `BatchJob` | a `Batchable` delegate's items, one at a time, with checkpoints | yes |

> **Note: running a job is guarded.** A job runs code on the server, so being
> able to reach `jobDAO` is not enough to submit one. The user's group needs
> `service.jobDAO`, and a permission for each kind of job it may submit:
> `job.create.<full class id>`, such as `job.create.foam.core.job.ShellJob`.
> Grant `ScriptJob` and `ShellJob` with care: they run whatever code or
> command the user gives them.

### ScriptJob: run BeanShell or JShell

`ScriptJob` runs its `code` on the server, as a FOAM BeanShell script in Admin →
Scripts runs: the code has `x`, the context, and `print()`, as it would there.
What it prints goes to the job's Output, one line at a time. `language` is
`BEANSHELL` by default, or `JSHELL`. JavaScript isn't supported as it runs only on the browser, so a `ScriptJob` with `language` set to JavaScript fails.

BeanShell is an interpreted, Java-like scripting language. It is more convenient to code in because you don't need to declare types or perform casts, but it runs much more slowly. JShell is real, compiled Java, so you don't get those shortcuts, but you do get Java's full performance. You can still prototype in BeanShell, but if performance matters, convert the script to JShell afterward.

```java
ScriptJob job = new ScriptJob(x);
job.setTitle("ten-steps");
job.setCode(
  "for ( int i = 1 ; i <= 10 ; i++ ) {" +
  "  x.get(\"job\").reportProgress(x, \"Step \" + i, i * 10);" +
  "}" +
  "print(\"done\");");
((foam.dao.DAO) x.get("jobDAO")).put(job);
```

- **`title`** names the job in `jobDAO`; it defaults to the class name.
- **`x.get("job")` is the job.** The script runs in a context of its own, so
  it gets the job from that context before updating it with
  `reportProgress(x, statusMsg, progress)`. In JShell, which is typed, it
  needs a cast: `((foam.core.job.Job) x.get("job"))`.
- **`print()`** adds a line to the job's Output, and each line is saved to
  `jobDAO` as it is printed, so you can watch it as the job runs.

### ShellJob: run a command

`ShellJob` runs a shell command on the server, such as `node`, `git` or a
script of your own. Its `script` goes to a shell with `-c`, so it may hold
several lines and pipes. Each line the command prints, to stdout or stderr,
goes to the job's Output as it comes.

```java
ShellJob job = new ShellJob(x);
job.setTitle("count-files");
job.setScript("ls -R | wc -l");
((foam.dao.DAO) x.get("jobDAO")).put(job);
```

- **A non-zero exit code fails the job.** Start the script with `set -e` to
  stop at the first command that fails.
- **It runs with the server's PATH and working directory,** unless you set
  `workingDir` or `envVars`. If the server can't find a program, such as
  `node`, the Output shows the shell's error and the job fails.

### PythonJob: run Python

`PythonJob` runs a Python program on the server, through
[uv](https://docs.astral.sh/uv/), which installs the packages it needs on the
first run and reuses them after that. Its `command` holds the arguments that
follow `python`:

```java
PythonJob job = new PythonJob(x);
job.setTitle("train");
job.setCommand(new String[] { "-m", "mlx_lm.lora", "--iters", "100" });
job.setRequirements(new String[] { "mlx-lm" });
((foam.dao.DAO) x.get("jobDAO")).put(job);
```

- **What the program prints goes to the job's Output,** line by line.
- **It can be suspended,** see [Suspend and resume](#suspend-and-resume).
- **uv must be installed on the server;** set `useUv` to `false` to run
  `python3` directly instead.

### BatchJob: many items, with checkpoints

`BatchJob` runs work that is a list of items, such as files to read or records
to convert, one item at a time. The work itself is its `delegate`, an object
that implements `foam.core.job.Batchable`:

| Method | Called |
|---|---|
| `collectBatches(x)` | once, first: returns the list of item ids |
| `processBatch(x, item)` | once per item |
| `completeBatches(x, job)` | once, after the last item; optional |

For example, a `Batchable` that sends a reminder for each unpaid invoice:

```javascript
foam.CLASS({
  package: 'com.example',
  name: 'InvoiceReminders',
  implements: [ 'foam.core.job.Batchable' ],

  javaImports: [
    'foam.dao.ArraySink',
    'foam.dao.DAO',
    'java.util.ArrayList',
    'java.util.List',
    'static foam.mlang.MLang.EQ'
  ],

  methods: [
    {
      name: 'collectBatches',
      type: 'List',
      args: 'Context x',
      javaCode: `
        List ids = new ArrayList();
        List invoices = ((ArraySink) ((DAO) x.get("invoiceDAO"))
          .where(EQ(Invoice.PAID, false))
          .select(new ArraySink())).getArray();
        for ( Object o : invoices ) ids.add(String.valueOf(((Invoice) o).getId()));
        return ids;
      `
    },
    {
      name: 'processBatch',
      args: 'Context x, String item',
      javaCode: `
        Invoice invoice = (Invoice) ((DAO) x.get("invoiceDAO")).find(Long.valueOf(item));
        // ... send the reminder for invoice ...
      `
    }
  ]
});
```

It runs as the delegate of a `BatchJob`:

```java
InvoiceReminders reminders = new InvoiceReminders(x);

BatchJob job = new BatchJob(x);
job.setDelegate(reminders);
job.setRunKey("reminders-2026-12-29");
((foam.dao.DAO) x.get("jobDAO")).put(job);
```

- **The run key names the run.** After each item, `BatchJob` records it in
  `batchRecordDAO`. Submit a job with the same run key again, and it skips the
  items already done; use a new run key to start over.
- **An item that throws doesn't stop the run.** Its error goes to the Output,
  and a rerun with the same run key tries it again.
- **It can be suspended,** see [Suspend and resume](#suspend-and-resume).

## Suspend and resume

`BatchJob` and `PythonJob` extend `SuspendableJob`, which adds a **Suspend**
action to a running job. The action only sets the job's status to
`SUSPENDING`; the job's own `execute()` notices it and stops cleanly:

- **`BatchJob`** checks before each item. It stops before the next one, sets
  `SUSPENDED`, and writes in the Output where it stopped. To resume, submit a
  new `BatchJob` with the same delegate and run key: the checkpoints skip what
  is done.
- **`PythonJob`** checks after each line its subprocess prints. It stops the
  subprocess with SIGTERM, so the program can save its state first (MLX, for
  example, saves a checkpoint), and kills it if it is still running after two
  minutes. Whether the work can continue from there is up to the Python
  program and its own checkpoints.

A job of your own can support Suspend the same way: extend `SuspendableJob`,
and in `execute()`, find the job in `jobDAO` again between steps and stop when
its status is `SUSPENDING`. For an example, see `execute` in
[`BatchJob`](../../src/foam/core/job/BatchJob.js), which checks before each
item, or `shouldSuspend_` in [`PythonJob`](../../src/foam/core/job/PythonJob.js),
which checks after each line of output.

## What survives a restart

- **Jobs are lost.** `jobDAO` keeps them in memory only (`NO_JOURNAL`): a job is
  work in flight, not a record. After a restart, the job and its Output are
  gone, and a job that was running has stopped.
- **Checkpoints are kept.** `batchRecordDAO` is journaled, in `batchRecords` (see
  [Journal files](JournalFiles.md)). Submit the `BatchJob` again with the same
  run key, and it continues where it stopped.
- **What the job stored in a journaled DAO is kept.** What a job produces
  depends on the job; if you need to keep it, store it in a journaled DAO.
