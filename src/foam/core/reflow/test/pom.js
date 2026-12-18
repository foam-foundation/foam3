/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.POM({
  name: 'test',
  files: [
    { name: 'DAOPromptRunningTest', flags: 'js&test|java&test' },
    { name: 'ColumnParserTest', flags: 'js&test|java&test' },
    { name: 'DependencyScannerTest', flags: 'js&test|java&test' },
    { name: 'FlowAuthorizationTest', flags: 'js&test|java&test' },
    { name: 'FlowHistoryRuleActionTest', flags: 'js&test|java&test' },
    { name: 'FlowScriptShapeTest', flags: 'js&test|java&test' },
    { name: 'BlockCmdSaveTest', flags: 'js&test|java&test' },
    { name: 'MarkdownExampleTagTest', flags: 'js&test|java&test' },
    { name: 'MarkdownTermTagTest', flags: 'js&test|java&test' },
    { name: 'FlowableTreeDetachJSTest', flags: 'js&test|java&test' },
    { name: 'ConsoleDetachJSTest', flags: 'js&test|java&test' },
    { name: 'CommandToolTest', flags: 'js&test|java&test' },
    { name: 'CommandCloneTest', flags: 'js&test|java&test' },
    { name: 'MappingAScriptTest', flags: 'js&test|java&test' },
    { name: 'FlowDocumentDocsTest',   flags: 'js&test|java&test' },
    { name: 'UploadTestRow',          flags: 'js&test|java&test' },
    { name: 'BrowserUploadBatch',     flags: 'java&test' },
    { name: 'UploadAgentJobTest',     flags: 'js&test|java&test' },
    { name: 'UploadSinkJobTest',      flags: 'js&test|java&test' }
  ]
});
