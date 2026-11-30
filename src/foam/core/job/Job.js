/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.job',
  name: 'Job',
  abstract: true,

  implements: [
    'foam.lang.ContextAgent',
    'foam.core.auth.Authorizable',
    'foam.core.auth.CreatedAware',
    'foam.core.auth.CreatedByAware'
  ],

  documentation: `Base class for a long-running task executed on the server.

    Submit a Job to the jobDAO and the put returns as soon as the row is
    written, carrying the generated UUID. A Rule hands the Job to the
    threadPool wrapped in a JobRunner, which owns the status transitions, so an
    implementation only has to supply execute(). The submitter polls
    jobDAO.find(id) to watch it run; nothing about this needs a new endpoint.

    This exists because a task submitted synchronously through DAO.cmd() is
    bounded by the gateway's request timeout, and the work does not care about
    that limit.

    A Job that can say how far along it is calls reportProgress() as it goes.
    One that cannot leaves progress at -1, which reads as "unknown", not "0%".

    Job is the jobDAO's 'of', so every storable Job extends it: an MDAO indexes
    through its 'of' id PropertyInfo, which casts, and an interface generates no
    ClassInfo to index by.`,

  javaImports: [
    'foam.dao.DAO',
    'foam.lang.X',
    'foam.core.auth.AuthService',
    'foam.core.auth.AuthorizationException',
    'foam.core.auth.CreatedByAware',
    'foam.core.auth.Subject'
  ],

  tableColumns: [
    'id',
    'title',
    'status',
    'progress',
    'statusMsg',
    'created',
    'createdBy',
    'executionTime'
  ],

  properties: [
    {
      documentation: `UUID, made when the Job is, so a put the network sends again is the same Job.
        The handle the submitter polls with.`,
      class: 'String',
      name: 'id',
      factory: function() { return foam.uuid.randomGUID(); },
      javaFactory: 'return java.util.UUID.randomUUID().toString();',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      documentation: `What this Job is, for telling Jobs apart in the GUI.
        Defaults to the short class name; a creator can set it explicitly.`,
      class: 'String',
      name: 'title',
      factory: function() { return this.cls_.name; },
      javaFactory: 'return getClass().getSimpleName();'
    },
    {
      class: 'Enum',
      of: 'foam.core.job.JobStatus',
      name: 'status',
      value: 'SCHEDULED',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      documentation: 'Human readable detail of what the Job is doing right now.',
      class: 'String',
      name: 'statusMsg',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      documentation: `Lasting messages, such as warnings and results, appended by
        out(). Where each statusMsg replaces the last, output keeps every line.`,
      class: 'String',
      name: 'output',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO',
      view: {
        class: 'foam.u2.view.ModeAltView',
        readView: { class: 'foam.u2.view.PreView' }
      }
    },
    {
      documentation: `Completion percentage, or -1 when the Job cannot determine
        its own. Optional: only a Job that calls reportProgress() moves it.`,
      class: 'Int',
      name: 'progress',
      value: -1,
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      documentation: 'Stack trace of the Throwable that failed the Job. Only set on FAILED.',
      class: 'String',
      name: 'exception',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO',
      view: {
        class: 'foam.u2.view.ModeAltView',
        readView: { class: 'foam.u2.view.PreView' }
      }
    },
    {
      documentation: `Jobs submitted with the same non-empty group run one at a time, in
        the order they were put (first in, first out), as the rules of one rule group do.
        Jobs with no group run as soon as a thread is free. When a Job in a group fails,
        the Jobs that were put after it do not run: they end FAILED with a message naming
        the Job that failed, unless they set runAfterFailure. The queue is in memory.`,
      class: 'String',
      name: 'group'
    },
    {
      documentation: `A Job in a group normally does not run once an earlier Job of its group
        has failed. One that must, for example to record the outcome or clean up after
        the others, sets this.`,
      class: 'Boolean',
      name: 'runAfterFailure'
    },
    {
      documentation: 'Wall-clock run time, set when the Job stops, whether it completed or failed.',
      class: 'Duration',
      name: 'executionTime',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    }
  ],

  methods: [
    {
      name: 'save',
      documentation: `Write this Job's current state back to the jobDAO so a
        poller can see it. The jobDAO clones on put, so this instance stays
        mutable and can be saved again as the Job advances.

        A Job with no id was run directly, not submitted to the jobDAO, so
        there is nothing to update. Putting it would create it in the jobDAO,
        and the SubmitJob rule would run it a second time.`,
      args: 'X x',
      javaCode: `
        if ( foam.util.SafetyUtil.isEmpty(getId()) ) return;
        ((DAO) x.get("jobDAO")).inX(x).put(this);
      `
    },
    {
      name: 'out',
      documentation: `Append a line to output. It reaches the jobDAO with the next
        save(), or when the Job stops.`,
      args: 'String msg',
      javaCode: `
        setOutput(foam.util.SafetyUtil.isEmpty(getOutput()) ? msg : getOutput() + "\\n" + msg);
      `
    },
    {
      name: 'reportProgress',
      documentation: 'Record how far along this Job is and publish it to the jobDAO.',
      args: 'X x, String statusMsg, int progress',
      javaCode: `
        setStatusMsg(statusMsg);
        setProgress(progress);
        if ( ! foam.util.SafetyUtil.isEmpty(getId()) ) {
          // client might have changed the Job's status, so fetch it and update this clone before saving
          Job current = (Job) ((DAO) x.get("jobDAO")).find(getId());
          if ( current != null ) setStatus(current.getStatus());
        }
        save(x);
      `
    },
    {
      documentation: `A Job runs code on the server, and some Jobs, such as
        ShellJob and ScriptJob, run whatever code the submitter supplies, so
        access to the jobDAO is not enough to submit one. Submitting needs
        job.create.<full class id>, e.g. job.create.foam.core.job.ShellJob.
        The full id, not the short name, keeps a grant for one package's
        ShellJob from also covering a ShellJob in another package; its dots
        let a wildcard such as job.create.foam.core.job.* grant a whole package.`,
      name: 'authorizeOnCreate',
      javaCode: `
        String permission = "job.create." + getClassInfo().getId();
        if ( ! ((AuthService) x.get("auth")).check(x, permission) )
          throw new AuthorizationException("You do not have permission to submit " + getClassInfo().getId());
      `
    },
    {
      name: 'authorizeOnRead',
      javaCode: `
        isOwnerOrHasPermission(x, this, "read");
      `
    },
    {
      name: 'authorizeOnUpdate',
      javaCode: `
        isOwnerOrHasPermission(x, oldObj, "update");
      `
    },
    {
      name: 'authorizeOnDelete',
      javaCode: `
        isOwnerOrHasPermission(x, this, "remove");
      `
    },
    {
      name: 'isOwnerOrHasPermission',
      documentation: `A user may read, update or delete a Job they submitted.
        Anyone holding job.[operation].* may do so to any Job, which is how the
        system user runs the retention sweep.`,
      args: 'Context x, FObject obj, String action',
      javaThrows: [ 'foam.core.auth.AuthorizationException' ],
      javaCode: `
        Subject subject = (Subject) x.get("subject");
        if ( subject.getUser().getId() == ((CreatedByAware) obj).getCreatedBy() &&
             subject.getRealUser().getId() == ((CreatedByAware) obj).getCreatedByAgent() )
          return;

        AuthService auth = (AuthService) x.get("auth");
        if ( auth.check(x, "job." + action + ".*") ) return;

        throw new AuthorizationException("You do not have permission to " + action + " this Job");
      `
    }
  ]
});
