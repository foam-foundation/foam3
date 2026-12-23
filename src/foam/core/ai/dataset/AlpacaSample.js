/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.ENUM({
  package: 'foam.core.ai.dataset',
  name: 'AlpacaSampleStatus',

  values: [
    { name: 'NEW',       label: 'New'       },
    { name: 'CREATED',   label: 'Created'   },
    { name: 'DIRTY',     label: 'Dirty'     },
    { name: 'DISCARDED', label: 'Discarded' }
  ]
});


foam.CLASS({
  package: 'foam.core.ai.dataset',
  name: 'AlpacaSample',

  documentation: `
    One instruction-answer training pair in Alpaca format.
    id defaults to the first 16 hex chars of SHA-256(instruction + output),
    computed on the server when the sample is first stored, and serves as a
    dedup key: dao.find(id) before every put().
  `,

  javaImports: [
    'java.nio.charset.StandardCharsets',
    'java.security.MessageDigest',
    'java.util.HexFormat'
  ],

  tableColumns: [ 'id', 'status', 'reviewed', 'relevance', 'charCount', 'category', 'sourceFile', 'instruction' ],

  searchColumns: [ 'category', 'sourceFile' ],

  corpus: [ 'instruction' ],

  properties: [
    {
      class: 'String',
      name: 'id',
      documentation: `
        SHA-256(instruction + output), truncated to 16 hex chars. Java only:
        a JS factory could run while the create form is still empty. Not
        recomputed when the sample is edited, so the key stays stable.
      `,
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO',
      javaFactory: 'return hash_(getInstruction() + getOutput());'
    },
    {
      class: 'String',
      name: 'instruction',
      onKey: true,
      required: true,
      view: { class: 'foam.u2.tag.TextArea', rows: 3, cols: 80 }
    },
    {
      class: 'String',
      name: 'input',
      onKey: true,
      documentation: 'Existing code context passed to the model. Empty for from-scratch tasks.',
      view: { class: 'foam.u2.tag.TextArea', rows: 6, cols: 80 }
    },
    {
      class: 'String',
      name: 'output',
      onKey: true,
      required: true,
      view: { class: 'foam.u2.tag.TextArea', rows: 10, cols: 80 }
    },
    {
      class: 'String',
      name: 'sourceFile',
      documentation: 'Path of the source file this sample was generated from.',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      class: 'String',
      name: 'category',
      documentation: 'Content-type tag set by the generator (e.g. js, java, jrl, markdown).',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      class: 'Enum',
      of: 'foam.core.ai.dataset.AlpacaSampleStatus',
      name: 'status',
      value: 'NEW',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    },
    {
      class: 'Boolean',
      name: 'reviewed',
      value: false
    },
    {
      class: 'Int',
      name: 'relevance',
      documentation: 'Count of semantically similar samples rejected in favour of this one.',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO',
      value: 0
    },
    {
      class: 'Int',
      name: 'charCount',
      documentation: 'Total character length of instruction + input + output. Set by AlpacaSampleCreateRuleAction on every put.',
      createVisibility: 'HIDDEN',
      updateVisibility: 'RO'
    }
  ],

  methods: [
    function toSummary() {
      return this.instruction.substring(0, 80);
    },
    {
      name: 'hash_',
      type: 'String',
      args: 'String text',
      javaCode: `
        try {
          MessageDigest md    = MessageDigest.getInstance("SHA-256");
          byte[]        bytes = md.digest(text.getBytes(StandardCharsets.UTF_8));
          return HexFormat.of().formatHex(bytes).substring(0, 16);
        } catch ( Exception e ) {
          throw new RuntimeException("SHA-256 unavailable", e);
        }
      `
    }
  ]
});
