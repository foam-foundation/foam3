/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow',
  name: 'BlockTag',
  extends: 'foam.u2.Element',

  imports: [
    'findFlowChildByName',
    'scope?'
  ],

  properties: [
//    ['nodeName', 'div'],
    {
      name: 'src',
      attribute: 'BOTH',
      xxxpreSet: function(o, n) {
        if ( ! this.scope ) return n;

        // If the src is the name of a value from the scope (probably from reflow) then
        // use that image's imageData if it has it instead
        let block = this.scope[n];

        if ( block ) {
        }
        return n;
      }
    }
  ],

  methods: [
    function render() {
      this.SUPER();

      let self = this;

      this.dynamic(function(src) {
        if ( ! self.scope ) { this.add('no scope'); return; }

        let block = self.scope[src];

//        if ( ! block )  { this.add('no block'); return; }

        if ( ! block ) {
          block = self.findFlowChildByName(src);
          debugger;
        }
        // Block is the block's value, not the actual Block object
        if ( block.addToE ) {
          block.addToE(this);
        } else {
          let block2 = block.clone(self);
          block2.parentNode = undefined;
          block2.element_ = undefined;
          this.add(block2);
        }
      });
    }
  ]
});


foam.SCRIPT({
  package: 'foam.core.reflow',
  name: 'BlockTagScript',
  code: function() {
    foam.__context__.registerElement(foam.core.reflow.BlockTag, 'block');
  }
});
