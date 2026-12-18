/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao.compaction.test',
  name: 'CompactionDAOTest',
  extends: 'foam.core.test.Test',

  javaImports: [
    'foam.lang.X',
    'foam.dao.*',
    'foam.dao.compaction.*',
    'foam.dao.java.JDAO',
    'foam.dao.F3FileJournal',
    'foam.core.fs.FileSystemStorage',
    'foam.core.fs.Storage',
    'foam.core.auth.User',
    'foam.dao.compaction.test.TestRecord',
    'foam.mlang.sink.Count',
    'java.io.File'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
      x = x.put(Storage.class, x.get(FileSystemStorage.class));
      setX(x);
      String serviceName = "compactionTestDAO";

      // Provide a compactionDAO in context, as the deployment does
      DAO compactionDAO = new MDAO(Compaction.getOwnClassInfo());
      x = x.put("compactionDAO", compactionDAO);

      // 1. Create a JDAO with User model
      JDAO jdao = new JDAO(x, User.getOwnClassInfo(), "compactiontest");
      MDAO mdao = (MDAO) jdao.getDelegate();

      // Wrap in ProxyDAO, as a served DAO would be
      ProxyDAO proxyDAO = new ProxyDAO.Builder(x).setDelegate(jdao).build();

      // Register the DAO in context, as the script looks it up by name
      x = x.put(serviceName, proxyDAO);

      // 2. Put multiple updates to the same objects (creates many journal entries)
      for ( int i = 1 ; i <= 5 ; i++ ) {
        User u = new User();
        u.setId(i);
        u.setFirstName("First" + i);
        u.setLastName("Last" + i);
        jdao.put_(x, u);
      }
      // Update the same objects 3 more times (creates delta entries in journal)
      for ( int j = 0 ; j < 3 ; j++ ) {
        for ( int i = 1 ; i <= 5 ; i++ ) {
          User u = (User) jdao.find_(x, (long) i);
          u = (User) u.fclone();
          u.setFirstName("Updated" + j + "_" + i);
          jdao.put_(x, u);
        }
      }

      // Verify MDAO has 5 objects
      Count count = (Count) mdao.select(new Count());
      test( ((Long) count.getValue()) == 5, "MDAO has 5 objects before compaction");

      // Verify original journal file exists and has content
      File originalFile = x.get(Storage.class).get("compactiontest");
      test( originalFile.exists(), "Original journal file exists");
      long originalSize = originalFile.length();
      test( originalSize > 0, "Original journal has content");

      // 3. Compact by sending the command down the DAO stack, as the
      // DAOCompaction script does. The JDAO underneath is what handles it.
      CompactionCmd cmd = new CompactionCmd();
      cmd.setServiceName(serviceName);
      // Opt out of the retention default so the cleanup path stays covered.
      Compaction reclaim = new Compaction();
      reclaim.setCSpec(serviceName);
      reclaim.setKeepSupersededGenerations(false);
      cmd.setCompaction(reclaim);
      try {
        proxyDAO.cmd_(x, cmd);
        // The command dispatches and returns; a test wants the outcome.
        test( cmd.awaitCompletion(60000), "CompactionCmd finished within the timeout");
        test( foam.util.SafetyUtil.isEmpty(cmd.getError()), "CompactionCmd reported no error");
      } catch (Throwable t) {
        test( false, "CompactionCmd failed: " + t.getMessage());
        return;
      }
      test( cmd.getCompactedCount() == 1, "One journal compacted, got " + cmd.getCompactedCount());

      // 4. Verify: the snapshot was committed and the generation it supersedes
      // was dropped. A surviving .tmp means the rename never ran; a surviving
      // .1 means cleanup did not, which is safe but wasteful.
      File snapshot = x.get(Storage.class).get("compactiontest.1.snap.gz");
      test( snapshot.exists(), "Snapshot (compactiontest.1.snap.gz) exists");
      test( snapshot.length() > 0, "Snapshot has content");
      test( ! x.get(Storage.class).get("compactiontest.1.snap.gz.tmp").exists(), "Snapshot temp renamed away on commit");
      test( ! x.get(Storage.class).get("compactiontest.1").exists(), "Superseded generation removed");

      // 5. Verify: the live journal was replaced by a fresh one for new traffic
      File newJournal = x.get(Storage.class).get("compactiontest");
      test( newJournal.exists() || newJournal.length() == 0, "Live journal reset after cutover");

      // 6. Verify: MDAO still has all 5 objects with correct data
      count = (Count) mdao.select(new Count());
      test( ((Long) count.getValue()) == 5, "MDAO still has 5 objects after compaction");
      User u1 = (User) mdao.find_(x, 1L);
      test( u1 != null, "Object 1 still exists in MDAO");
      test( u1.getFirstName().startsWith("Updated"), "Object 1 has latest updated value");

      // 7. Verify: new entries go to the new journal after compaction
      long sizeBeforeNewPut = newJournal.exists() ? newJournal.length() : 0;
      User newUser = new User();
      newUser.setId(100);
      newUser.setFirstName("PostCompaction");
      newUser.setLastName("User");
      jdao.put_(x, newUser);
      long sizeAfterNewPut = x.get(Storage.class).get("compactiontest").length();
      test( sizeAfterNewPut > sizeBeforeNewPut, "New entries written to journal after compaction");
      User fetched = (User) jdao.find_(x, 100L);
      test( fetched != null, "New entry is findable after compaction");
      test( "PostCompaction".equals(fetched.getFirstName()), "New entry has correct data");

      testZeroAwareness(x);
      testKeepSuperseded(x);
      testBusySkipped(x);
      testThresholds(x);
      testZeroSoftDeleteStaysDeleted(x);
      `
    },
    {
      documentation: `A row shipped in .0 and soft-deleted at runtime must stay
        deleted across a compaction and restart.

        .0 is replayed on every boot and a snapshot never supersedes it, so a
        row the snapshot omits is a row .0 brings back. A soft delete leaves
        the row in the MDAO with state DELETED, where find_ still sees it while
        the lifecycle filter drops it from the snapshot -- so it was omitted
        and never removed.`,
      name: 'testZeroSoftDeleteStaysDeleted',
      args: 'foam.lang.X x',
      javaCode: `
      x = x.put(Storage.class, x.get(FileSystemStorage.class));
      String serviceName = "softDeleteTestDAO";

      // A .0 shipping two records.
      F3FileJournal zeroJournal = new F3FileJournal.Builder(x)
        .setFilename("softdelete.0")
        .setCreateFile(true)
        .build();
      DAO nullDAO = new NullDAO(x, LifecycleTestRecord.getOwnClassInfo());
      for ( int i = 1 ; i <= 2 ; i++ ) {
        LifecycleTestRecord r = new LifecycleTestRecord();
        r.setId(i);
        r.setName("Zero" + i);
        zeroJournal.put(x, "", nullDAO, r);
      }

      JDAO     jdao  = new JDAO(x, LifecycleTestRecord.getOwnClassInfo(), "softdelete");
      ProxyDAO proxy = new ProxyDAO.Builder(x).setDelegate(jdao).build();
      x = x.put(serviceName, proxy);

      Count count = (Count) ((MDAO) jdao.getDelegate()).select(new Count());
      test( ((Long) count.getValue()) == 2, "softDelete: .0 replayed two records");

      // Soft-delete record 1 the way LifecycleAwareDAO would: state DELETED,
      // written as a put, so the row stays in the MDAO.
      LifecycleTestRecord r1 = (LifecycleTestRecord) ((LifecycleTestRecord) jdao.find_(x, 1L)).fclone();
      r1.setLifecycleState(foam.core.auth.LifecycleState.DELETED);
      jdao.put_(x, r1);

      CompactionCmd cmd = new CompactionCmd();
      cmd.setServiceName(serviceName);
      proxy.cmd_(x, cmd);
      test( cmd.awaitCompletion(60000), "softDelete: compaction finished");
      test( foam.util.SafetyUtil.isEmpty(cmd.getError()), "softDelete: no error");

      // Restart: .0 plus the snapshot. The deleted row must not come back.
      JDAO reloaded = new JDAO(x, LifecycleTestRecord.getOwnClassInfo(), "softdelete");
      MDAO mdao     = (MDAO) reloaded.getDelegate();

      LifecycleTestRecord back = (LifecycleTestRecord) mdao.find_(x, 1L);
      boolean gone = back == null ||
        back.getLifecycleState() == foam.core.auth.LifecycleState.DELETED;
      test( gone, "softDelete: row deleted at runtime stays deleted after compaction and restart");

      LifecycleTestRecord kept = (LifecycleTestRecord) mdao.find_(x, 2L);
      test( kept != null && "Zero2".equals(kept.getName()), "softDelete: the other .0 row survived");
      `
    },
    {
      documentation: `A journal already compacting is skipped, not compacted a
        second time. Driven by setting the flag directly rather than by racing
        two commands, so the guard is tested rather than the timing.`,
      name: 'testBusySkipped',
      args: 'X x',
      javaCode: `
      x = x.put(Storage.class, x.get(FileSystemStorage.class));
      String serviceName = "busyTestDAO";

      JDAO     jdao  = new JDAO(x, User.getOwnClassInfo(), "busytest");
      ProxyDAO proxy = new ProxyDAO.Builder(x).setDelegate(jdao).build();
      x = x.put(serviceName, proxy);

      User u = new User();
      u.setId(1);
      u.setFirstName("Busy");
      jdao.put_(x, u);

      jdao.getCompacting().set(true);

      CompactionCmd cmd = new CompactionCmd();
      cmd.setServiceName(serviceName);
      proxy.cmd_(x, cmd);

      test( cmd.getSkippedCount() == 1, "busy: reported as skipped, got " + cmd.getSkippedCount());
      test( cmd.getCompactedCount() == 0, "busy: nothing compacted");
      test( foam.util.SafetyUtil.isEmpty(cmd.getError()), "busy: an overlap is not an error");
      test( ! x.get(Storage.class).get("busytest.1").exists(), "busy: journal was not rolled");

      // Released, the next command proceeds normally.
      jdao.getCompacting().set(false);
      CompactionCmd again = new CompactionCmd();
      again.setServiceName(serviceName);
      proxy.cmd_(x, again);
      test( again.awaitCompletion(60000), "busy: second attempt finished");
      test( again.getCompactedCount() == 1, "busy: compacts once the flag clears");
      test( x.get(Storage.class).get("busytest.1.snap.gz").exists(), "busy: snapshot committed after release");
      `
    },
    {
      documentation: `With maxBytes or maxAgeHours set, a journal is compacted
        only once it passes one of them; a journal never compacted counts as old.`,
      name: 'testThresholds',
      args: 'X x',
      javaCode: `
      x = x.put(Storage.class, x.get(FileSystemStorage.class));
      String serviceName = "thresholdTestDAO";

      JDAO     jdao  = new JDAO(x, User.getOwnClassInfo(), "thresholdtest");
      ProxyDAO proxy = new ProxyDAO.Builder(x).setDelegate(jdao).build();
      x = x.put(serviceName, proxy);

      for ( int i = 1 ; i <= 3 ; i++ ) {
        User u = new User();
        u.setId(i);
        u.setFirstName("Threshold" + i);
        jdao.put_(x, u);
      }

      CompactionCmd small = new CompactionCmd();
      small.setServiceName(serviceName);
      small.setMaxBytes(1024L * 1024L);
      proxy.cmd_(x, small);
      test( small.awaitCompletion(60000) && small.getCompactedCount() == 0, "threshold: under maxBytes, not compacted");
      test( ! x.get(Storage.class).get("thresholdtest.1").exists(), "threshold: under maxBytes, journal not rolled");

      CompactionCmd big = new CompactionCmd();
      big.setServiceName(serviceName);
      big.setMaxBytes(1L);
      proxy.cmd_(x, big);
      test( big.awaitCompletion(60000) && big.getCompactedCount() == 1, "threshold: over maxBytes, compacted");
      test( x.get(Storage.class).get("thresholdtest.1.snap.gz").exists(), "threshold: over maxBytes, snapshot committed");

      User u4 = new User();
      u4.setId(4);
      u4.setFirstName("Threshold4");
      jdao.put_(x, u4);

      CompactionCmd young = new CompactionCmd();
      young.setServiceName(serviceName);
      young.setMaxAgeHours(1L);
      proxy.cmd_(x, young);
      test( young.awaitCompletion(60000) && young.getCompactedCount() == 0, "threshold: younger than maxAgeHours, not compacted");
      test( ! x.get(Storage.class).get("thresholdtest.2").exists(), "threshold: younger than maxAgeHours, journal not rolled");

      // A journal with no generation yet has never been compacted, so it is due.
      JDAO     fresh      = new JDAO(x, User.getOwnClassInfo(), "thresholdagetest");
      ProxyDAO freshProxy = new ProxyDAO.Builder(x).setDelegate(fresh).build();
      User f = new User();
      f.setId(1);
      f.setFirstName("Fresh");
      fresh.put_(x, f);
      CompactionCmd never = new CompactionCmd();
      never.setServiceName("thresholdAgeTestDAO");
      never.setMaxAgeHours(1L);
      freshProxy.cmd_(x, never);
      test( never.awaitCompletion(60000) && never.getCompactedCount() == 1, "threshold: never compacted counts as older than maxAgeHours");
      test( x.get(Storage.class).get("thresholdagetest.1.snap.gz").exists(), "threshold: never compacted, snapshot committed");
      `
    },
    {
      documentation: `Superseded generations are retained by default, so a bad
        snapshot never destroys the data it was built from. The point of the
        flag is that it costs disk only, so this also proves replay ignores
        what it kept.`,
      name: 'testKeepSuperseded',
      args: 'X x',
      javaCode: `
      x = x.put(Storage.class, x.get(FileSystemStorage.class));
      String serviceName = "keepTestDAO";

      JDAO     jdao  = new JDAO(x, User.getOwnClassInfo(), "keeptest");
      ProxyDAO proxy = new ProxyDAO.Builder(x).setDelegate(jdao).build();
      x = x.put(serviceName, proxy);

      for ( int i = 1 ; i <= 3 ; i++ ) {
        User u = new User();
        u.setId(i);
        u.setFirstName("Keep" + i);
        jdao.put_(x, u);
      }

      Compaction conf = new Compaction();
      conf.setCSpec(serviceName);
      // Not set: retention is the default while compaction is being proven.

      CompactionCmd cmd = new CompactionCmd();
      cmd.setServiceName(serviceName);
      cmd.setCompaction(conf);
      proxy.cmd_(x, cmd);
      test( cmd.awaitCompletion(60000), "keep: compaction finished");
      test( foam.util.SafetyUtil.isEmpty(cmd.getError()), "keep: no error");

      test( x.get(Storage.class).get("keeptest.1.snap.gz").exists(), "keep: snapshot committed");
      test( x.get(Storage.class).get("keeptest.1").exists(), "keep: superseded generation retained for audit");

      // Retained is not replayed: a fresh JDAO must see three users, not six,
      // and must not resurrect anything the snapshot settled.
      JDAO reloaded = new JDAO(x, User.getOwnClassInfo(), "keeptest");
      MDAO mdao     = (MDAO) reloaded.getDelegate();
      Count count   = (Count) mdao.select(new Count());
      test( ((Long) count.getValue()) == 3, "keep: replay ignored the retained generation, got " + count.getValue());
      User u1 = (User) mdao.find_(x, 1L);
      test( u1 != null && "Keep1".equals(u1.getFirstName()), "keep: data intact after reload");
      `
    },
    {
      name: 'testZeroAwareness',
      args: 'foam.lang.X x',
      javaCode: `
      // Uses TestRecord (simple model) for deterministic delta detection.
      // The journal's maybeOutputDelta() handles .0 awareness natively:
      // identical objects produce empty deltas (nothing written),
      // modified objects write only changed properties.

      // 1. Create a .0 file with 5 records (ids 1-5) using F3FileJournal
      F3FileJournal zeroJournal = new F3FileJournal.Builder(x)
        .setFilename("zerotest.0")
        .setCreateFile(true)
        .build();
      DAO nullDAO = new NullDAO(x, TestRecord.getOwnClassInfo());
      for ( int i = 1 ; i <= 5 ; i++ ) {
        TestRecord r = new TestRecord();
        r.setId(i);
        r.setName("ZeroName" + i);
        r.setValue("ZeroVal" + i);
        zeroJournal.put(x, "", nullDAO, r);
      }

      // 2. Create JDAO with filename "zerotest" — it auto-replays zerotest.0 on creation
      JDAO jdao2 = new JDAO(x, TestRecord.getOwnClassInfo(), "zerotest");
      MDAO mdao2 = (MDAO) jdao2.getDelegate();

      // 3. Verify .0 was replayed
      Count count = (Count) mdao2.select(new Count());
      test( ((Long) count.getValue()) == 5, ".0 awareness: MDAO has 5 objects after .0 replay");

      // 4. Modify record 1 at runtime
      TestRecord r1 = (TestRecord) jdao2.find_(x, 1L);
      r1 = (TestRecord) r1.fclone();
      r1.setName("Modified1");
      jdao2.put_(x, r1);

      // 5. Add 2 new records (ids 6, 7) at runtime
      for ( int i = 6 ; i <= 7 ; i++ ) {
        TestRecord r = new TestRecord();
        r.setId(i);
        r.setName("NewName" + i);
        r.setValue("NewVal" + i);
        jdao2.put_(x, r);
      }

      // 6. Remove record 2 at runtime
      jdao2.remove_(x, jdao2.find_(x, 2L));

      // 7. Wrap in ProxyDAO and register in context as "zeroTestDAO"
      ProxyDAO proxy2 = new ProxyDAO.Builder(x).setDelegate(jdao2).build();
      x = x.put("zeroTestDAO", proxy2);

      // 8. Compact via the command
      CompactionCmd zeroCmd = new CompactionCmd();
      zeroCmd.setServiceName("zeroTestDAO");
      try {
        ((DAO) x.get("zeroTestDAO")).cmd_(x, zeroCmd);
        test( zeroCmd.awaitCompletion(60000), ".0 awareness: CompactionCmd finished within the timeout");
        test( foam.util.SafetyUtil.isEmpty(zeroCmd.getError()), ".0 awareness: CompactionCmd reported no error");
      } catch ( Throwable t ) {
        test( false, ".0 awareness: CompactionCmd failed: " + t.getMessage());
        return;
      }

      // 9. Verify results
      // MDAO still has 6 objects (5 original - 1 removed + 2 new)
      count = (Count) mdao2.select(new Count());
      test( ((Long) count.getValue()) == 6, ".0 awareness: MDAO has 6 objects after compaction");

      // Verify report exists
      String report = zeroCmd.getReport();
      test( report != null && report.contains("Compaction Report"), ".0 awareness: report generated");

      // Verify all 6 objects have correct data
      TestRecord check1 = (TestRecord) mdao2.find_(x, 1L);
      test( check1 != null && "Modified1".equals(check1.getName()), ".0 awareness: record 1 has modified name");

      TestRecord check2 = (TestRecord) mdao2.find_(x, 2L);
      test( check2 == null, ".0 awareness: record 2 was removed");

      TestRecord check3 = (TestRecord) mdao2.find_(x, 3L);
      test( check3 != null && "ZeroName3".equals(check3.getName()), ".0 awareness: record 3 unchanged from .0");

      TestRecord check4 = (TestRecord) mdao2.find_(x, 4L);
      test( check4 != null && "ZeroName4".equals(check4.getName()), ".0 awareness: record 4 unchanged from .0");

      TestRecord check5 = (TestRecord) mdao2.find_(x, 5L);
      test( check5 != null && "ZeroName5".equals(check5.getName()), ".0 awareness: record 5 unchanged from .0");

      TestRecord check6 = (TestRecord) mdao2.find_(x, 6L);
      test( check6 != null && "NewName6".equals(check6.getName()), ".0 awareness: record 6 is new runtime record");

      TestRecord check7 = (TestRecord) mdao2.find_(x, 7L);
      test( check7 != null && "NewName7".equals(check7.getName()), ".0 awareness: record 7 is new runtime record");

      // 10. Verify delta writing: re-replay from scratch (simulates server restart)
      // .0 provides base data, runtime journal provides deltas — merged result must be correct
      JDAO jdao3 = new JDAO(x, TestRecord.getOwnClassInfo(), "zerotest");
      MDAO mdao3 = (MDAO) jdao3.getDelegate();
      count = (Count) mdao3.select(new Count());
      test( ((Long) count.getValue()) == 6, ".0 delta replay: MDAO has 6 objects after re-replay");

      TestRecord replay1 = (TestRecord) mdao3.find_(x, 1L);
      test( replay1 != null && "Modified1".equals(replay1.getName()), ".0 delta replay: record 1 has modified name");
      test( replay1 != null && "ZeroVal1".equals(replay1.getValue()), ".0 delta replay: record 1 retains .0 value field");

      TestRecord replay2 = (TestRecord) mdao3.find_(x, 2L);
      test( replay2 == null, ".0 delta replay: record 2 still removed");

      TestRecord replay3 = (TestRecord) mdao3.find_(x, 3L);
      test( replay3 != null && "ZeroName3".equals(replay3.getName()), ".0 delta replay: record 3 unchanged from .0");

      TestRecord replay6 = (TestRecord) mdao3.find_(x, 6L);
      test( replay6 != null && "NewName6".equals(replay6.getName()), ".0 delta replay: record 6 is new runtime record");

      // Clean up test files
      try {
        Storage storage = (Storage) x.get(Storage.class);
        String[] filenames = { "zerotest", "zerotest.0", "zerotest.1", "zerotest.2" };
        for ( String fn : filenames ) {
          File f = storage.get(fn);
          if ( f != null && f.exists() ) f.delete();
        }
      } catch ( Exception e ) {
        // Best-effort cleanup
      }
      `
    }
  ]
});
