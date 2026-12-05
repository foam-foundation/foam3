/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.ENUM({
  package: 'foam.core.job',
  name: 'JobStatus',

  documentation: `Lifecycle of a Job in the jobDAO.

    Modelled on ScriptStatus, less UNSCHEDULED and INTERRUPTED: a Job is
    submitted to run once, so it is never parked unscheduled, and there is no
    interrupt path to cancel one. COMPLETED and FAILED are terminal, and are
    the only states the retention sweep removes.`,

  properties: [
    {
      class: 'Boolean',
      name: 'terminal',
      documentation: 'The Job has ended and nothing changes its status again: COMPLETED and FAILED.'
    }
  ],

  values: [
    {
      name: 'SCHEDULED',
      label: 'Scheduled',
      ordinal: 0,
      color: '$textSecondary',
      background: '$statusNeutralBackground'
    },
    {
      name: 'RUNNING',
      label: 'Running',
      ordinal: 1,
      color: '$statusWarnText',
      background: '$statusWarnBackground'
    },
    {
      name: 'COMPLETED',
      terminal: true,
      label: 'Completed',
      ordinal: 2,
      color: '$statusSuccessText',
      background: '$statusSuccessBackground'
    },
    {
      name: 'FAILED',
      terminal: true,
      label: 'Failed',
      ordinal: 3,
      color: '$statusDangerText',
      background: '$statusDangerBackground'
    },
    {
      name: 'SUSPENDING',
      label: 'Suspending',
      ordinal: 4,
      color: '$statusWarnText',
      background: '$statusWarnBackground'
    },
    {
      name: 'SUSPENDED',
      label: 'Suspended',
      ordinal: 5,
      color: '$textSecondary',
      background: '$statusNeutralBackground'
    }
  ]
});
