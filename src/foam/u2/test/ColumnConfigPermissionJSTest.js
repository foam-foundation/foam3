/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.test',
  name: 'ColumnConfigPermissionJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `The Edit Columns picker must honour a column's
    columnPermissionRequired the same way the grid does. Before this fix a
    selected column name that was not in the permission-filtered allowlist
    was resurrected from the raw model, so a user who could not see
    Lifecycle State in the grid still saw it in the picker (on first load,
    after Reset Columns and from a saved layout). The fix guards the two raw
    model lookups in getColumns against data.allColumns, which is the
    allowlist the available-column path already uses.`,

  requires: [
    'foam.u2.view.ColumnConfigPropView'
  ],

  methods: [
    {
      name: 'runTest',
      code: async function(x) {
        // Minimal model with two plain properties and one that would be dropped
        // by the grid's columnPermissionRequired check.
        var Model = foam.CLASS({
          package: 'foam.u2.test.cfg',
          name: 'FakeRow',
          properties: [
            { class: 'String', name: 'name' },
            { class: 'String', name: 'email' },
            {
              class: 'String',
              name: 'lifecycleState',
              columnPermissionRequired: true
            }
          ]
        });

        // Fake the DAOControllerConfig surface ColumnConfigPropView reads: of,
        // columns (what the DAO exposes), allColumns (the permission-filtered
        // list the grid uses) and selectedColumnNames (what Reset Columns and a
        // saved layout both feed in).
        function makeData(selected) {
          return foam.lang.FObject.create({}, x).copyFrom({
            of: Model,
            columns: [ 'name', 'email', 'lifecycleState' ],
            allColumns: [ 'name', 'email' ],
            selectedColumnNames: selected,
            updateColumns: function() {},
            resetColWidths: function() {}
          });
        }

        var picker = this.ColumnConfigPropView.create({
          data: makeData([ 'name', 'email', 'lifecycleState' ])
        }, x);
        var cols = picker.getColumns();
        var names = cols.map(c => c.rootProperty[0]);
        this.assert(
          ! names.includes('lifecycleState'),
          'Default selected columns: lifecycleState must not appear in the picker'
        );
        this.assert(
          names.includes('name') && names.includes('email'),
          'Default selected columns: name and email must still appear'
        );

        // Reset Columns clears selectedColumnNames and the picker then reads
        // the DAO's default columns, which still include lifecycleState for
        // models that list it. The same getColumns call must still drop it.
        var resetPicker = this.ColumnConfigPropView.create({
          data: makeData([ 'name', 'email', 'lifecycleState' ])
        }, x);
        var resetCols = resetPicker.getColumns();
        var resetNames = resetCols.map(c => c.rootProperty[0]);
        this.assert(
          ! resetNames.includes('lifecycleState'),
          'After Reset Columns: lifecycleState must not resurface'
        );

        // Control case: grant the permission by putting lifecycleState in
        // allColumns. The picker must now show it.
        var allowed = foam.lang.FObject.create({}, x).copyFrom({
          of: Model,
          columns: [ 'name', 'email', 'lifecycleState' ],
          allColumns: [ 'name', 'email', 'lifecycleState' ],
          selectedColumnNames: [ 'name', 'email', 'lifecycleState' ],
          updateColumns: function() {},
          resetColWidths: function() {}
        });
        var allowedPicker = this.ColumnConfigPropView.create({ data: allowed }, x);
        var allowedNames = allowedPicker.getColumns().map(c => c.rootProperty[0]);
        this.assert(
          allowedNames.includes('lifecycleState'),
          'With the permission: lifecycleState must appear in the picker'
        );
      }
    }
  ]
});
