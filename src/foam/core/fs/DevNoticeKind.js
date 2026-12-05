/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.ENUM({
  package: 'foam.core.fs',
  name: 'DevNoticeKind',

  documentation: `What a foam.core.fs.DevNotice asks of the person. The watch loop names it on line 3 of its notice
    file (tools/HotSwapLoop.js); foam.u2.ViewReloader sends RELOAD and ERROR for what it could not do in the page.
    A toast fades; any other kind is a banner that stays until it is replaced or cleared.`,

  properties: [
    {
      class: 'String',
      name: 'color',
      documentation: 'The CSS token of the banner\'s edge.'
    },
    {
      class: 'Boolean',
      name: 'toast',
      documentation: 'Shown as a toast that fades, not as a banner.'
    }
  ],

  values: [
    { name: 'RESTART', label: 'Restart needed', color: '$warn400' },
    { name: 'ERROR',   label: 'Error',          color: '$destructive400' },
    { name: 'RELOAD',  label: 'Reload the page', color: '$primary400' },
    { name: 'INFO',    label: 'Info',           toast: true }
  ]
});
