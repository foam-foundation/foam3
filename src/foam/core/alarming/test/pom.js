/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.POM({
  name: "test",

  files: [
    { name: "CandlestickAlarmTest",                                   flags: "js|java" },
    { name: "DiskSpaceMonitoringAgentTest",                           flags: "js|java" }
  ],
  javaFiles: [
    { name: "OMAlarmTest" }
  ]
});
