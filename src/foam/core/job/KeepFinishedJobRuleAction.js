/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.job',
  name: 'KeepFinishedJobRuleAction',

  implements: [ 'foam.core.ruler.RuleAction' ],

  documentation: `Stops a resent put from undoing a Job that has already started.

    A submitter that never saw its first reply sends the same Job again, with the
    same id and status SCHEDULED. A put of an existing id is an update, and only a
    create submits a Job, so SCHEDULED on an update never runs anything: written over
    COMPLETED or FAILED it would leave a poller waiting forever, and written over
    SUSPENDED it would leave a Job nothing runs or sweeps. So when the incoming Job is
    SCHEDULED and the stored one has any other status, this before rule makes the
    incoming Job a copy of the stored one, and the put changes nothing. A running Job's
    own saves carry RUNNING, SUSPENDING or an end status, so they pass.

    The resend can arrive while the runner saves the end. The rule sets requiresLock,
    so the jobDAO reads oldObj and writes under one lock, and oldObj is the Job as
    stored at the write.`,

  javaImports: [
    'foam.lang.PropertyInfo'
  ],

  methods: [
    {
      name: 'applyAction',
      javaCode: `
        if ( ( (Job) obj ).getStatus() != JobStatus.SCHEDULED ) return;
        if ( ( (Job) oldObj ).getStatus() == JobStatus.SCHEDULED ) return;

        for ( Object o : obj.getClassInfo().getAxiomsByClass(PropertyInfo.class) ) {
          PropertyInfo p = (PropertyInfo) o;
          if ( p.isSet(oldObj) ) p.set(obj, p.get(oldObj));
          else                   p.clear(obj);
        }
      `
    }
  ]
});
