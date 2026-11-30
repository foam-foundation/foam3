/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.job',
  name: 'KeepFinishedJobRuleAction',

  implements: [ 'foam.core.ruler.RuleAction' ],

  documentation: `Stops a late put from undoing a Job that has already started or ended.

    A submitter that never saw its first reply sends the same Job again, with the
    same id and status SCHEDULED. A put of an existing id is an update, and only a
    create submits a Job, so SCHEDULED on an update never runs anything: written over
    COMPLETED or FAILED it would leave a poller waiting forever, and written over
    SUSPENDED it would leave a Job nothing runs or sweeps. A Suspend pressed as the
    Job ends would likewise write SUSPENDING over COMPLETED. So this before rule makes
    the incoming Job a copy of the stored one, and the put changes nothing, when the
    incoming Job is SCHEDULED and the stored one is not, or when the stored one is
    terminal (JobStatus.terminal: COMPLETED or FAILED) and the status changes. A running
    Job's own saves carry RUNNING, SUSPENDING or its end, so they pass.

    The resend can arrive while the runner saves the end. The rule sets requiresLock,
    so the jobDAO holds its lock from this rule until the write and reads oldObj again
    under it; the runner's saves are updates too, so they wait on it. The rule also runs
    on a create: two puts of one new id can both read no Job, and the second must not
    write SCHEDULED over the Job the first one started.`,

  javaImports: [
    'foam.lang.PropertyInfo'
  ],

  methods: [
    {
      name: 'applyAction',
      javaCode: `
        // Nothing stored: a first create, or a Job removed since it was read.
        if ( oldObj == null ) return;
        Job current = (Job) oldObj;

        JobStatus incoming = ( (Job) obj ).getStatus();
        JobStatus stored   = current.getStatus();
        boolean   resent   = incoming == JobStatus.SCHEDULED && stored != JobStatus.SCHEDULED;
        boolean   reopened = stored.getTerminal() && incoming != stored;
        if ( ! resent && ! reopened ) return;

        for ( Object o : obj.getClassInfo().getAxiomsByClass(PropertyInfo.class) ) {
          PropertyInfo p = (PropertyInfo) o;
          if ( p.isSet(current) ) p.set(obj, p.get(current));
          else                   p.clear(obj);
        }
      `
    }
  ]
});
