/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.job.test',
  name: 'JobTest',
  extends: 'foam.core.test.Test',

  documentation: `Covers the jobDAO contract end to end: submitting returns a
    UUID without waiting on the work, the status transitions are visible to a
    poller, a throwing Job is recorded as FAILED with its stack trace, and the
    retention sweep only takes finished Jobs that are old enough.`,

  javaImports: [
    'foam.core.job.BatchJob',
    'foam.core.job.Job',
    'foam.core.job.JobStatus',
    'foam.core.job.RemoveOldJobsAgent',
    'foam.dao.DAO',
    'foam.lang.X',
    'foam.util.SafetyUtil',
    'java.util.Date',
    'java.util.UUID',
    'java.util.concurrent.CountDownLatch'
  ],

  constants: [
    {
      documentation: 'Ceiling on how long a test waits for a Job to finish.',
      name: 'AWAIT_TIMEOUT',
      type: 'Long',
      value: 30000
    },
    {
      name: 'DAY',
      type: 'Long',
      value: 86400000
    }
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        DAO jobDAO = ((DAO) x.get("jobDAO")).inX(x);

        testSubmitDoesNotBlock(jobDAO);
        testCompletedJob(jobDAO);
        testFailedJob(jobDAO);
        testRetention(x, jobDAO);
        testResentPutAfterFinish(jobDAO);
        testSameIdRunsOnce(jobDAO);
        testResentPutRacingTheEnd(jobDAO);
        testConcurrentCreatesRunOnce(jobDAO);
        testRemovedRunningJobRunsOnce(jobDAO);
        testResentPutOnSuspendedJob(jobDAO);
        testDirectRunIsNotStored(x, jobDAO);
        testGroupRunsInOrderOneAtATime(jobDAO);
        testGroupFailureSkipsTheRest(jobDAO);
        testGroupSurvivesAThrowingSave(jobDAO);
        testNoGroupRunsTogether(jobDAO);
        testResentQueuedJobRunsOnce(jobDAO);
        testBatchJobCompletes(jobDAO);
      `
    },
    {
      name: 'putGroupJob',
      documentation: 'Puts a CountingJob into the group, with the id group:n the way a batch sender names its Jobs.',
      type: 'foam.core.job.test.CountingJob',
      args: 'foam.dao.DAO jobDAO, String group, int n, int sleepMs, boolean fails',
      javaCode: `
        CountingJob job = new CountingJob();
        job.setId(group + ":" + n);
        job.setGroup(group);
        job.setTag(group + "-" + n);
        job.setOverlapKey(group);
        job.setSleepMs(sleepMs);
        job.setFails(fails);
        return (CountingJob) jobDAO.put(job);
      `
    },
    {
      name: 'testGroupRunsInOrderOneAtATime',
      documentation: `Jobs of one group run in the order they were put, never two at once, as the
        rules of a rule group do. Each takes 60 ms, so a Job that started before its predecessor
        ended would show as an overlap.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        String group = "ordered-" + UUID.randomUUID();
        for ( int i = 0 ; i < 6 ; i++ ) putGroupJob(jobDAO, group, i, 60, false);

        Job last = awaitJob(jobDAO, group + ":5");
        test(last.getStatus() == JobStatus.COMPLETED, "the last Job of the group completes, actual: " + last.getStatus());

        java.util.List<String> ran = new java.util.ArrayList<>();
        for ( String tag : CountingJob.ORDER ) if ( tag.startsWith(group) ) ran.add(tag);
        java.util.List<String> expected = new java.util.ArrayList<>();
        for ( int i = 0 ; i < 6 ; i++ ) expected.add(group + "-" + i);
        test(expected.equals(ran), "the group runs in the order it was put, actual: " + ran);
        test(! CountingJob.OVERLAPPED.contains(group), "no two Jobs of a group run at the same time");
      `
    },
    {
      name: 'testGroupFailureSkipsTheRest',
      documentation: `After Job 1 fails, Jobs 2 and 3 end FAILED without running and say which batch
        failed. Job 4 asks for runAfterFailure, as a Job that cleans up after the group does, so it runs.
        A Job put into the group after the failure was seen is refused the same way.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        String group = "failing-" + UUID.randomUUID();
        for ( int i = 0 ; i < 4 ; i++ ) putGroupJob(jobDAO, group, i, 20, i == 1);

        CountingJob cleanup = new CountingJob();
        cleanup.setId(group + ":4");
        cleanup.setGroup(group);
        cleanup.setTag(group + "-4");
        cleanup.setOverlapKey(group);
        cleanup.setRunAfterFailure(true);
        jobDAO.put(cleanup);

        awaitJob(jobDAO, group + ":4");

        test(awaitJob(jobDAO, group + ":0").getStatus() == JobStatus.COMPLETED, "the Job before the failure completes");
        Job failed = awaitJob(jobDAO, group + ":1");
        test(failed.getStatus() == JobStatus.FAILED, "the failing Job ends FAILED, actual: " + failed.getStatus());
        test(failed.getException().contains("CountingJob " + group + "-1 fails"),
          "the failing Job keeps its own error, actual: " + failed.getException());

        for ( int i = 2 ; i <= 3 ; i++ ) {
          Job skipped = awaitJob(jobDAO, group + ":" + i);
          test(skipped.getStatus() == JobStatus.FAILED, "Job " + i + " behind the failure ends FAILED, actual: " + skipped.getStatus());
          test(("Not run: job " + group + ":1 of this group failed").equals(skipped.getException()),
            "Job " + i + " says which job failed, actual: " + skipped.getException());
          test(CountingJob.RUNS.get(group + "-" + i) == null, "Job " + i + " never ran");
        }

        test(awaitJob(jobDAO, group + ":4").getStatus() == JobStatus.COMPLETED,
          "a Job with runAfterFailure runs after the failure");

        putGroupJob(jobDAO, group, 5, 0, false);
        Job late = awaitJob(jobDAO, group + ":5");
        test(late.getStatus() == JobStatus.FAILED && late.getException().startsWith("Not run:"),
          "a Job put after the failure is refused too, actual: " + late.getStatus() + " " + late.getException());
      `
    },
    {
      name: 'testGroupSurvivesAThrowingSave',
      documentation: `The write that marks a Job RUNNING throws. The group's agent must not die with
        the group still marked running: the Job ends FAILED and the Job put after it ends FAILED
        without running, instead of staying SCHEDULED for good.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        String group = "saving-" + UUID.randomUUID();
        CountingJob first = new CountingJob();
        first.setId(group + ":0");
        first.setGroup(group);
        first.setTag(group + "-0");
        first.setOverlapKey(group);
        first.setSaveFails(true);
        jobDAO.put(first);
        putGroupJob(jobDAO, group, 1, 0, false);

        Job a = awaitJob(jobDAO, group + ":0");
        Job b = awaitJob(jobDAO, group + ":1");
        test(a.getStatus() == JobStatus.FAILED, "the Job whose save threw ends FAILED, actual: " + a.getStatus());
        test(b.getStatus() == JobStatus.FAILED && b.getException().startsWith("Not run:"),
          "the Job behind it ends FAILED without running, actual: " + b.getStatus() + " " + b.getException());
        test(CountingJob.RUNS.get(group + "-1") == null, "the Job behind it never ran");
      `
    },
    {
      name: 'testNoGroupRunsTogether',
      documentation: `A Job with no group is unchanged: it goes straight to the thread pool, so
        Jobs that take 400 ms each overlap.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        String key = "ungrouped-" + UUID.randomUUID();
        for ( int i = 0 ; i < 3 ; i++ ) {
          CountingJob job = new CountingJob();
          job.setTag(key + "-" + i);
          job.setOverlapKey(key);
          job.setSleepMs(400);
          jobDAO.put(job);
        }
        long deadline = System.currentTimeMillis() + AWAIT_TIMEOUT;
        while ( System.currentTimeMillis() < deadline && ( CountingJob.RUNS.get(key + "-2") == null || CountingJob.ACTIVE.get(key).get() > 0 ) ) {
          try { Thread.sleep(25); } catch ( InterruptedException e ) { }
        }
        test(CountingJob.OVERLAPPED.contains(key), "Jobs without a group still run at the same time");
      `
    },
    {
      name: 'testResentQueuedJobRunsOnce',
      documentation: `A batch put again while it waits behind a slow Job in its group is the same Job:
        it runs once.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        String group = "resent-" + UUID.randomUUID();
        putGroupJob(jobDAO, group, 0, 300, false);
        putGroupJob(jobDAO, group, 1, 0, false);
        putGroupJob(jobDAO, group, 1, 0, false);
        putGroupJob(jobDAO, group, 2, 0, false);

        Job last = awaitJob(jobDAO, group + ":2");
        test(last.getStatus() == JobStatus.COMPLETED, "the group completes, actual: " + last.getStatus());
        awaitJob(jobDAO, group + ":1");
        expect(CountingJob.RUNS.get(group + "-1").get(), 1, "a Job put twice while queued runs once");
      `
    },
    {
      name: 'testSubmitDoesNotBlock',
      documentation: `The point of the whole mechanism: a submit has to come
        back inside the gateway's request timeout no matter how long the work
        takes. Three seconds of work stands in for the minutes a real Job runs.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        SleepJob job = new SleepJob();
        job.setSteps(30);
        job.setStepTime(100);

        long start     = System.currentTimeMillis();
        Job  submitted = (Job) jobDAO.put(job);
        long elapsed   = System.currentTimeMillis() - start;

        test(! SafetyUtil.isEmpty(submitted.getId()), "submit generates an id");

        boolean isUUID = true;
        try {
          UUID.fromString(submitted.getId());
        } catch ( IllegalArgumentException e ) {
          isUUID = false;
        }
        test(isUUID, "the generated id is a UUID, actual: " + submitted.getId());

        test(elapsed < 1000, "submit returns without waiting on ~3s of work, actual: " + elapsed + "ms");

        Job done = awaitJob(jobDAO, submitted.getId());
        test(done.getStatus() == JobStatus.COMPLETED,
          "a job that outlives its submit still completes, actual: " + done.getStatus());
      `
    },
    {
      name: 'testBatchJobCompletes',
      documentation: 'BatchJob calls the delegate\'s completeBatches() once, after the last item.',
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        RecordingBatchable delegate = new RecordingBatchable();
        delegate.setItems(new String[] { "a", "b", "c" });

        BatchJob job = new BatchJob();
        job.setDelegate(delegate);

        Job done = awaitJob(jobDAO, ((Job) jobDAO.put(job)).getId());

        test(done.getStatus() == JobStatus.COMPLETED,
          "the batch job completes, actual: " + done.getStatus());
        test("completed after 3 items".equals(done.getOutput()),
          "completeBatches runs once, after every item, actual: " + done.getOutput());
      `
    },
    {
      name: 'testCompletedJob',
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        SleepJob job = new SleepJob();
        job.setSteps(4);
        job.setStepTime(25);

        Job submitted = (Job) jobDAO.put(job);

        // put returns a snapshot taken before the runner touches the job.
        test(submitted.getStatus() == JobStatus.SCHEDULED,
          "a submitted job starts SCHEDULED, actual: " + submitted.getStatus());
        test(submitted.getProgress() == -1,
          "progress defaults to -1, actual: " + submitted.getProgress());

        Job done = awaitJob(jobDAO, submitted.getId());

        test(done.getStatus() == JobStatus.COMPLETED,
          "the job completes, actual: " + done.getStatus());
        test(done.getProgress() == 100,
          "progress reflects what the job reported, actual: " + done.getProgress());
        test("step 4 of 4".equals(done.getStatusMsg()),
          "statusMsg carries the last step reported, actual: " + done.getStatusMsg());
        test(done.getExecutionTime() > 0,
          "executionTime is populated on success, actual: " + done.getExecutionTime());
        test(SafetyUtil.isEmpty(done.getException()),
          "no exception on success, actual: " + done.getException());
        test(done.getCreated() != null, "created is stamped for the retention sweep");
      `
    },
    {
      name: 'testFailedJob',
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        SleepJob job = new SleepJob();
        job.setSteps(3);
        job.setStepTime(10);
        job.setFailAtStep(1);

        Job done = awaitJob(jobDAO, ((Job) jobDAO.put(job)).getId());

        test(done.getStatus() == JobStatus.FAILED,
          "a throwing job ends FAILED, actual: " + done.getStatus());
        test(done.getException().contains("SleepJob failed at step 1"),
          "the exception carries the message, actual: " + done.getException());
        test(done.getException().contains("foam.core.job.test.SleepJob.execute"),
          "the exception carries the stack trace, actual: " + done.getException());
        test(done.getExecutionTime() > 0,
          "executionTime is populated on failure, actual: " + done.getExecutionTime());
        test(done.getProgress() == 33,
          "progress keeps the last value the job reported, actual: " + done.getProgress());
      `
    },
    {
      name: 'testRetention',
      args: 'X x, foam.dao.DAO jobDAO',
      javaCode: `
        String oldFinished = ageJob(jobDAO, runToCompletion(jobDAO), JobStatus.COMPLETED, 2 * DAY);
        String oldRunning  = ageJob(jobDAO, runToCompletion(jobDAO), JobStatus.RUNNING,   2 * DAY);
        String recent      = runToCompletion(jobDAO);

        new RemoveOldJobsAgent().execute(x);

        test(jobDAO.find(oldFinished) == null,
          "a finished job older than the retention age is removed");
        test(jobDAO.find(oldRunning) != null,
          "a RUNNING job is never swept, however old");
        test(jobDAO.find(recent) != null,
          "a finished job inside the retention age is kept");
      `
    },
    {
      name: 'testResentPutAfterFinish',
      documentation: `A submitter that never saw the first reply sends the same Job again,
        with its id and status SCHEDULED. After the Job ended, that put must change nothing,
        or a poller waiting for COMPLETED or FAILED would wait forever.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        SleepJob ok = new SleepJob();
        ok.setSteps(1);
        ok.setStepTime(1);
        String okId = ((Job) jobDAO.put(ok)).getId();
        awaitJob(jobDAO, okId);

        SleepJob resentOk = new SleepJob();
        resentOk.setId(okId);
        resentOk.setSteps(1);
        resentOk.setStepTime(1);
        jobDAO.put(resentOk);
        test(((Job) jobDAO.find(okId)).getStatus() == JobStatus.COMPLETED,
          "a put of a COMPLETED job's id leaves it COMPLETED, actual: " + ((Job) jobDAO.find(okId)).getStatus());

        SleepJob bad = new SleepJob();
        bad.setSteps(1);
        bad.setStepTime(1);
        bad.setFailAtStep(0);
        String badId = ((Job) jobDAO.put(bad)).getId();
        awaitJob(jobDAO, badId);

        SleepJob resentBad = new SleepJob();
        resentBad.setId(badId);
        resentBad.setSteps(1);
        jobDAO.put(resentBad);
        Job after = (Job) jobDAO.find(badId);
        test(after.getStatus() == JobStatus.FAILED,
          "a put of a FAILED job's id leaves it FAILED, actual: " + after.getStatus());
        test(after.getException().contains("SleepJob failed at step 0"),
          "the stored exception survives the resent put, actual: " + after.getException());

        // A Suspend pressed as the Job ends puts SUSPENDING over COMPLETED.
        Job late = (Job) jobDAO.find(okId).fclone();
        late.setStatus(JobStatus.SUSPENDING);
        jobDAO.put(late);
        test(((Job) jobDAO.find(okId)).getStatus() == JobStatus.COMPLETED,
          "a SUSPENDING put on a COMPLETED job leaves it COMPLETED, actual: " + ((Job) jobDAO.find(okId)).getStatus());
      `
    },
    {
      name: 'testSameIdRunsOnce',
      documentation: `The same id put twice before the first reply is one Job: the second put is
        an update, and only a create submits to the threadPool.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        String tag = "same-id-" + UUID.randomUUID();
        String id  = "client-chosen-" + UUID.randomUUID();
        for ( int i = 0 ; i < 2 ; i++ ) {
          CountingJob job = new CountingJob();
          job.setId(id);
          job.setTag(tag);
          jobDAO.put(job);
        }
        Job done = awaitJob(jobDAO, id);
        test(done.getStatus() == JobStatus.COMPLETED, "the job with a client-chosen id completes, actual: " + done.getStatus());
        test(id.equals(done.getId()), "the jobDAO keeps the client's id, actual: " + done.getId());

        // A late second run would show up shortly after the first.
        try {
          Thread.sleep(300);
        } catch ( InterruptedException e ) { }
        expect(CountingJob.RUNS.get(tag).get(), 1, "two puts of one id run the job once");
      `
    },
    {
      name: 'testResentPutRacingTheEnd',
      documentation: `A resent put that arrives while the Job is ending must not undo the end.
        The resend used to read the stored Job as RUNNING, the runner then saved COMPLETED,
        and the resend's write of SCHEDULED landed on top: nothing runs the Job again, so a
        poller waits forever. The window is a few microseconds, so each round resends 20
        times while a Job that does no work ends, and every round must end COMPLETED.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        int stuck = 0;
        String last = "none";
        for ( int round = 0 ; round < 200 ; round++ ) {
          String id = "race-" + UUID.randomUUID();
          for ( int i = 0 ; i < 21 ; i++ ) {
            CountingJob job = new CountingJob();
            job.setId(id);
            job.setTag(id);
            jobDAO.put(job);
          }

          long deadline = System.currentTimeMillis() + 2000;
          Job job = (Job) jobDAO.find(id);
          while ( job.getStatus() != JobStatus.COMPLETED && System.currentTimeMillis() < deadline ) {
            try {
              Thread.sleep(5);
            } catch ( InterruptedException e ) {
              Thread.currentThread().interrupt();
              break;
            }
            job = (Job) jobDAO.find(id);
          }
          if ( job.getStatus() != JobStatus.COMPLETED ) {
            stuck++;
            last = job.getStatus().getName();
          }
        }
        expect(stuck, 0, "every round ends COMPLETED; a stuck round last read " + last);
      `
    },
    {
      name: 'testConcurrentCreatesRunOnce',
      documentation: `A first put that stalls is sent again before it returns, so two puts of a
        new id can arrive together. Both used to read "no such Job", both were creates, and
        the Job ran twice, and a create that wrote last could put SCHEDULED over the end.
        Each round starts 8 puts of one new id at the same moment: the Job must run once
        and still read COMPLETED once the puts are done.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        String[] ids = new String[50];
        for ( int round = 0 ; round < ids.length ; round++ ) {
          String id = "together-" + UUID.randomUUID();
          ids[round] = id;
          CountDownLatch start = new CountDownLatch(1);
          Thread[] puts = new Thread[8];
          for ( int i = 0 ; i < puts.length ; i++ ) {
            puts[i] = new Thread(() -> {
              CountingJob job = new CountingJob();
              job.setId(id);
              job.setTag(id);
              try {
                start.await();
              } catch ( InterruptedException e ) {
                return;
              }
              jobDAO.put(job);
            });
            puts[i].start();
          }
          start.countDown();
          for ( Thread t : puts ) {
            try {
              t.join();
            } catch ( InterruptedException e ) { }
          }
          awaitJob(jobDAO, id);
        }

        // A late second run would show up shortly after the first.
        try {
          Thread.sleep(300);
        } catch ( InterruptedException e ) { }
        int wrong = 0;
        int stuck = 0;
        for ( String id : ids ) {
          java.util.concurrent.atomic.AtomicInteger runs = CountingJob.RUNS.get(id);
          if ( runs == null || runs.get() != 1 ) wrong++;
          if ( ((Job) jobDAO.find(id)).getStatus() != JobStatus.COMPLETED ) stuck++;
        }
        expect(wrong, 0, "8 puts of one new id at the same moment run the Job once, in every round");
        expect(stuck, 0, "8 puts of one new id at the same moment leave the Job COMPLETED, in every round");
      `
    },
    {
      name: 'testDirectRunIsNotStored',
      documentation: `A Job can also run without the jobDAO, as a DAO command does
        (dao.cmd(job)). Its progress reports must not put it in the jobDAO: that put would be a
        SCHEDULED create, and the submit rule would run it a second time. A browser gives every
        Job it sends an id, so the check covers a Job with an id as well as one without.`,
      args: 'X x, foam.dao.DAO jobDAO',
      javaCode: `
        String tag = "direct-" + UUID.randomUUID();
        CountingJob job = new CountingJob();
        job.setTag(tag);
        long before = ((foam.mlang.sink.Count) jobDAO.select(new foam.mlang.sink.Count())).getValue();
        job.reportProgress(x, "running directly", 50);
        job.save(x);

        try {
          Thread.sleep(300);
        } catch ( InterruptedException e ) { }
        long after = ((foam.mlang.sink.Count) jobDAO.select(new foam.mlang.sink.Count())).getValue();
        test(SafetyUtil.isEmpty(job.getId()), "a Job run directly keeps no id, actual: " + job.getId());
        expect(after - before, 0L, "a Job run directly is not put in the jobDAO");
        test(CountingJob.RUNS.get(tag) == null, "a Job run directly is not started by the submit rule");

        String sentTag = "direct-sent-" + UUID.randomUUID();
        CountingJob sent = new CountingJob();
        sent.setId(UUID.randomUUID().toString());
        sent.setTag(sentTag);
        sent.reportProgress(x, "running directly", 50);
        sent.save(x);
        try {
          Thread.sleep(300);
        } catch ( InterruptedException e ) { }
        test(jobDAO.find(sent.getId()) == null, "a Job run directly with an id is not put in the jobDAO");
        test(CountingJob.RUNS.get(sentTag) == null, "a Job run directly with an id is not started by the submit rule");
      `
    },
    {
      name: 'testRemovedRunningJobRunsOnce',
      documentation: `A Job removed while it runs: its runner still saves the end. With no stored
        Job, that save must not create the Job again and have the submit rule start it.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        String tag = "removed-" + UUID.randomUUID();
        CountingJob job = new CountingJob();
        job.setTag(tag);
        job.setSleepMs(300);
        String id = ((Job) jobDAO.put(job)).getId();

        long deadline = System.currentTimeMillis() + AWAIT_TIMEOUT;
        while ( ((Job) jobDAO.find(id)).getStatus() != JobStatus.RUNNING && System.currentTimeMillis() < deadline ) {
          try {
            Thread.sleep(5);
          } catch ( InterruptedException e ) { }
        }
        jobDAO.remove(jobDAO.find(id));

        // The runner ends after 300 ms; a second run would end 300 ms after that.
        try {
          Thread.sleep(1000);
        } catch ( InterruptedException e ) { }
        expect(CountingJob.RUNS.get(tag).get(), 1, "a Job removed while it runs is not run again by its runner's last save");
      `
    },
    {
      name: 'testResentPutOnSuspendedJob',
      documentation: `A suspended Job waits for a new submit. A resend must not leave it SCHEDULED,
        which nothing runs or sweeps.`,
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        CountingJob job = new CountingJob();
        job.setTag("suspended-" + UUID.randomUUID());
        job.setSleepMs(2000);
        String id = ((Job) jobDAO.put(job)).getId();

        // Wait for the runner's RUNNING save, so it cannot land after SUSPENDED.
        long deadline = System.currentTimeMillis() + AWAIT_TIMEOUT;
        while ( ((Job) jobDAO.find(id)).getStatus() != JobStatus.RUNNING && System.currentTimeMillis() < deadline ) {
          try {
            Thread.sleep(5);
          } catch ( InterruptedException e ) { }
        }
        Job suspended = (Job) jobDAO.find(id).fclone();
        suspended.setStatus(JobStatus.SUSPENDED);
        jobDAO.put(suspended);
        CountingJob resent = new CountingJob();
        resent.setId(id);
        jobDAO.put(resent);
        test(((Job) jobDAO.find(id)).getStatus() == JobStatus.SUSPENDED,
          "a resent put of a SUSPENDED job's id leaves it SUSPENDED, actual: " + ((Job) jobDAO.find(id)).getStatus());
        awaitJob(jobDAO, id);
      `
    },
    {
      name: 'awaitJob',
      documentation: `Poll the way a client would, by id, until the job reaches
        a terminal status. Returns the last state seen so that a timeout is
        reported as the status it got stuck on rather than as a null.`,
      type: 'foam.core.job.Job',
      args: 'foam.dao.DAO jobDAO, String id',
      javaCode: `
        long deadline = System.currentTimeMillis() + AWAIT_TIMEOUT;

        while ( System.currentTimeMillis() < deadline ) {
          Job job = (Job) jobDAO.find(id);
          if ( job != null &&
               ( job.getStatus() == JobStatus.COMPLETED ||
                 job.getStatus() == JobStatus.FAILED ) )
            return job;

          try {
            Thread.sleep(25);
          } catch ( InterruptedException e ) { }
        }

        return (Job) jobDAO.find(id);
      `
    },
    {
      documentation: 'Submits the smallest possible job and returns its id once it has finished.',
      name: 'runToCompletion',
      type: 'String',
      args: 'foam.dao.DAO jobDAO',
      javaCode: `
        SleepJob job = new SleepJob();
        job.setSteps(1);
        job.setStepTime(1);

        Job done = awaitJob(jobDAO, ((Job) jobDAO.put(job)).getId());
        test(done.getStatus() == JobStatus.COMPLETED,
          "retention fixture completes, actual: " + done.getStatus());
        return done.getId();
      `
    },
    {
      name: 'ageJob',
      documentation: `Backdates a job and sets the status the sweep is meant to
        judge it by. created is stamped on create only, so an update can
        rewrite it, and an update fires no rule, so the job is not re-submitted.`,
      type: 'String',
      args: 'foam.dao.DAO jobDAO, String id, foam.core.job.JobStatus status, long ageMs',
      javaCode: `
        Job job = (Job) jobDAO.find(id).fclone();
        job.setStatus(status);
        job.setCreated(new Date(System.currentTimeMillis() - ageMs));
        jobDAO.put(job);
        return id;
      `
    }
  ]
});
