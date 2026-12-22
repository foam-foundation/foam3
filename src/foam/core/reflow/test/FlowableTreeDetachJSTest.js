/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.test',
  name: 'FlowableTreeDetachJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `FlowableTree hides its context menu on a click anywhere on the
    document. The document outlives the tree, so the listener must go when the
    tree is removed; otherwise the document keeps the tree and its data.`,

  requires: [
    'foam.core.reflow.Block',
    'foam.core.reflow.FlowableTree'
  ],

  methods: [
    function runTest(x) {
      var tree = this.FlowableTree.create({ data: this.Block.create({ flowName: 'leakCheck' }) }, x);
      tree.write();
      try {
        tree.contextMenuVisible = true;
        document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        x.test(tree.contextMenuVisible === false, 'a click on the document closes the menu of a drawn tree');
        tree.contextMenuVisible = true;
        tree.remove();
        document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        x.test(tree.contextMenuVisible === true, 'a click on the document does nothing to a removed tree');
      } finally {
        if ( ! tree.isDetached() ) tree.remove();
      }
    }
  ]
});
