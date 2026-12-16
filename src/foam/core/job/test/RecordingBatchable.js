/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.job.test',
  name: 'RecordingBatchable',
  implements: [ 'foam.core.job.Batchable' ],

  documentation: `Batchable that processes its items by counting them, and
    reports the count with job.out() when the run is complete.`,

  javaImports: [
    'java.util.Arrays'
  ],

  properties: [
    {
      class: 'StringArray',
      name: 'items'
    },
    {
      class: 'Int',
      name: 'processed'
    }
  ],

  methods: [
    {
      name: 'collectBatches',
      javaCode: `return Arrays.asList(getItems());`
    },
    {
      name: 'processBatch',
      javaCode: `setProcessed(getProcessed() + 1);`
    },
    {
      name: 'completeBatches',
      javaCode: `job.out("completed after " + getProcessed() + " items");`
    }
  ]
});
