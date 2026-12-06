/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.job.test',
  name: 'JobClientTest',
  extends: 'foam.core.test.JSTest',

  documentation: `A browser puts a Job through the served jobDAO. The Job must carry its id on
    the first put, made in the browser, so a put the network sends again is the same Job and
    updates it, instead of a second Job that runs again. The network sends only the properties
    an object holds, so the id has to be made before the put even when the caller never reads it.`,

  requires: [
    'foam.core.job.Job',
    'foam.core.job.JobStatus',
    'foam.core.job.test.CountingJob',
    'foam.core.reflow.UploadAgent'
  ],

  methods: [
    async function runTest(x) {
      var E      = foam.mlang.Expressions.create();
      var jobDAO = x.jobDAO;
      var tag    = 'client-' + foam.uuid.randomGUID();

      try {
        // A caller that never reads the id: the put itself must send one.
        var job    = this.CountingJob.create({ tag: tag });
        var stored = await jobDAO.put(job);
        x.test(job.hasOwnProperty('id'), 'the put gives the Job an id in the browser');
        x.test(stored.id === job.id, 'the stored Job has the id the browser made, sent: ' + job.id + ', stored: ' + stored.id);

        // The network sending the same put again is the same Job, not a second one.
        await jobDAO.put(job);
        var count = await jobDAO.where(E.EQ(this.CountingJob.TAG, tag)).select(E.COUNT());
        x.test(count.value === 1, 'a second put of the same Job leaves one Job, actual: ' + count.value);

        // Jobs.poll no longer makes the id itself and still gets the Job to its end.
        var polled = this.CountingJob.create({ tag: tag + '-poll' });
        var done   = await foam.core.job.Jobs.poll(x, polled);
        x.test(done.id === polled.id, 'Jobs.poll follows the Job by the id the browser made');
        x.test(done.status === this.JobStatus.COMPLETED, 'Jobs.poll returns the Job completed, actual: ' + done.status);

        // A Job made with an id keeps it.
        var given = this.Job.create({ id: 'given-' + tag });
        await given.normalizeObj();
        x.test(given.id === 'given-' + tag, 'a Job made with an id keeps it, actual: ' + given.id);

        // UploadAgent has its own normalizeObj, which must still make the id and compress the rows.
        var agent = this.UploadAgent.create({ data: [ { a: 1 } ] });
        await agent.normalizeObj();
        x.test(agent.hasOwnProperty('id'), 'an UploadAgent gets its id from normalizeObj');
        x.test( !! agent.compressed, 'an UploadAgent still compresses its rows in normalizeObj');
      } finally {
        await jobDAO.where(E.IN(this.CountingJob.TAG, [ tag, tag + '-poll' ])).removeAll();
      }
    }
  ]
});
