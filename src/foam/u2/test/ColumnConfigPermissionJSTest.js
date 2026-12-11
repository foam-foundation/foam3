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

        // getColumns() reads data.of, data.columns, data.allColumns and
        // data.selectedColumnNames as plain fields and never touches a slot.
        // render() is the only place that subscribes to data.selectedColumnNames$
        // and the test never attaches the view to the DOM, so a plain JS object
        // is enough and a bare foam.lang.FObject would be wrong: copyFrom only
        // assigns declared properties, and FObject declares none of these.
        function makeData(allowed) {
          var defaultColumns = [ 'name', 'email', 'lifecycleState' ];
          return {
            of: Model,
            columns: defaultColumns.slice(),
            allColumns: allowed.slice(),
            selectedColumnNames: defaultColumns.slice(),
            // Mirror DAOControllerConfig.updateColumns: when the Reset action
            // clears selectedColumnNames, repopulate from the DAO's default
            // column list so getColumns re-reads the full list.
            updateColumns: function() {
              if ( ! this.selectedColumnNames )
                this.selectedColumnNames = defaultColumns.slice();
            },
            resetColWidths: function() {}
          };
        }

        // Fresh load: lifecycleState is a default column but the permission
        // allowlist does not include it, so the picker must drop it.
        var picker = this.ColumnConfigPropView.create({
          data: makeData([ 'name', 'email' ])
        }, x);
        var names = picker.getColumns().map(c => c.rootProperty[0]);
        this.assert(
          ! names.includes('lifecycleState'),
          'Default selected columns: lifecycleState must not appear in the picker'
        );
        this.assert(
          names.includes('name') && names.includes('email'),
          'Default selected columns: name and email must still appear'
        );

        // Reset Columns: call the real action. It sets selectedColumnNames to
        // undefined, calls updateColumns (which repopulates from defaults and
        // so puts lifecycleState back in), then recomputes columns. The fix
        // must still drop lifecycleState on this second pass.
        picker.resetColumns();
        var resetNames = picker.columns.map(c => c.rootProperty[0]);
        this.assert(
          ! resetNames.includes('lifecycleState'),
          'After Reset Columns: lifecycleState must not resurface'
        );

        // Control case: put lifecycleState in allColumns (permission granted).
        // The picker must now show it.
        var allowedPicker = this.ColumnConfigPropView.create({
          data: makeData([ 'name', 'email', 'lifecycleState' ])
        }, x);
        var allowedNames = allowedPicker.getColumns().map(c => c.rootProperty[0]);
        this.assert(
          allowedNames.includes('lifecycleState'),
          'With the permission: lifecycleState must appear in the picker'
        );
      }
    }
  ]
});
