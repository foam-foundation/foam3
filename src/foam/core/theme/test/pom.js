/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.POM({
  name: "test",
  files: [
    { name: "CSSAuditRule",                         flags: "js|java" },
    { name: "CSSAuditRuleTest",                     flags: "js&test|java&test" },
    { name: "CSSAuditTest",                         flags: "js|java" },
    { name: "ThemesFinishedRequestTest",            flags: "js&test|java&test" },
    { name: "TokenColumnsJSTest",                   flags: "js&test|java&test" },
    { name: "TokenOverrideVariantsJSTest",          flags: "js&test|java&test" },
    { name: "DesignTokensViewJSTest",               flags: "js&test|java&test" }
  ]
});
