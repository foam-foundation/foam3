/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.cmd',
  name: 'CellsValue',
  requires: [ 'foam.core.reflow.cells.Cells' ],
  properties: [ 'config' ],
  methods: [
    function addToE(e) {
      e.tag(this.Cells, this.config);
    }
  ]
});


foam.CLASS({
  package: 'foam.core.reflow.cmd',
  name: 'Cells',
  extends: 'foam.core.reflow.cmd.Command',

  requires: [ 'foam.core.reflow.cmd.CellsValue' ],

  properties: [
    [ 'description', 'Cells spreadsheet grid' ],
    [ 'category', 'transform' ],
    [ 'color', '$purple400' ]
  ],

  methods: [
    function execute(rows, cols) {
      this.addValue(this.CellsValue.create(rows && cols && {rows: rows, columns: cols}));
    }
  ]
});
