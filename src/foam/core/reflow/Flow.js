/**
 * @license
 * Copyright 2016 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow',
  name: 'Flow',

  implements: [
    'foam.core.auth.Authorizable',
    'foam.core.auth.CreatedAware',
    'foam.core.auth.CreatedByAware',
    'foam.core.auth.LastModifiedAware',
    'foam.core.auth.LastModifiedByAware',
    'foam.core.auth.ServiceProviderAware',
    'foam.mlang.Expressions'
  ],

  javaImports: [
    'foam.core.auth.AuthorizationException',
    'foam.core.auth.AuthService',
    'foam.core.auth.Subject',
    'foam.core.auth.User',
    'foam.lang.X',
    'java.util.Arrays'
  ],

  requires: [ 'foam.core.reflow.FlowHistoryRecord' ],

  imports: [ 'flowDAO', 'flowHistoryDAO?' ],

  ids: [ 'name' ],
/*
  axioms: [
    {
      class: 'foam.comics.v2.CannedQuery',
      label: 'Public',
      predicateFactory: function(e, cls) { return e.EQ(cls.IS_PUBLIC, true); }
    },
    {
      class: 'foam.comics.v2.CannedQuery',
      label: 'Private',
      predicateFactory: function(e, cls) { return e.EQ(cls.IS_PUBLIC, false); }
    }
  ],
    */

  tableColumns: [ 'category', 'name', 'source', 'description', 'status', 'version', /* 'isPublic', 'readOnly', */ 'reflow' ],

  searchColumns: [ 'category', 'name', 'status', 'source', 'keywords' ],

  topics: [ 'loadComplete' ],

  sections: [
    {
      name: 'general',
      title: 'General',
    },
    {
      name: 'scriptSection',
      title: 'Script',
      collapsable: true,
      permissionRequired: true, // requires flow.section.scriptsection to access
      properties: [ 'preLoadScript', 'script' ]
    },
    {
      name: 'historySection',
      title: 'History',
      collapsable: true,
      properties: [ 'history' ]
    }
  ],

  properties: [
    {
      class: 'String',
      name: 'name',
      section: 'general'
    },
    {
      class: 'String',
      name: 'category',
      section: 'general'
    },
    {
      class: 'String',
      name: 'label',
      expression: function(name) {
        return foam.String.labelize(name);
      },
      section: 'general'
    },
    {
      class: 'String',
      name: 'limitedEditPermission',
      hidden: true,
      documentation: 'Permission id required to access limited-edit controls; hidden from standard UI.'
    },
    {
      class: 'String',
      name: 'description',
      section: 'general',
      width: 80
    },
    {
      class: 'String',
      name: 'status',
      section: 'general',
      tableCellFormatter: function(value, obj) {
        if ( value.startsWith('PASSED') ) {
          this.style({color: foam.CSS.returnTokenValue('$success500', this.cls_, this.__subContext__)});
        } else if ( value.startsWith('FAILED') ) {
          this.style({color: foam.CSS.returnTokenValue('$destructive500', this.cls_, this.__subContext__)});
        } else if ( value.startsWith('WARNING') ) {
          this.style({color: foam.CSS.returnTokenValue('$warning500', this.cls_, this.__subContext__)});
        }
        this.add(value);
      },
      width: 20
    },
    {
      class: 'String',
      name: 'source',
      reactive: false,
      section: 'general',
      width: 30
    },
    {
      class: 'StringArray',
      section: 'general',
      name: 'keywords'
    },
    {
      class: 'String',
      section: 'general',
      name: 'notes',
      section: 'general',
      width: 80,
      view: { class: 'foam.u2.tag.TextArea', rows: 3, cols: 78 }
    },
    {
      class: 'Enum',
      of: 'foam.core.reflow.FlowAccess',
      name: 'accessLevel',
      section: 'general',
      label: 'Access',
      value: foam.core.reflow.FlowAccess.PUBLIC_RW
    },
    {
      class: 'FObjectArray',
      of: 'foam.core.reflow.UserFlowAccess',
      name: 'specifiedUserAccess',
      autoValidate: true,
      section: 'general',
      visibility: function(accessLevel) {
        return accessLevel != foam.core.reflow.FlowAccess.SHARED ? foam.u2.DisplayMode.HIDDEN : foam.u2.DisplayMode.RW;
      }
    },
    {
      name: 'lastModifiedByAgent',
      hidden: true
    },
    {
      name: 'createdByAgent',
      hidden: true
    },
    {
      class: 'Reference',
      of: 'foam.core.auth.ServiceProvider',
      name: 'spid',
      reactive: false,
      section: 'general',
      readPermissionRequired: true,
      writePermissionRequired: true
    },
    {
      class: 'Int',
      name: 'version',
      visibility: 'HIDDEN',
      reactive: false,
      section: 'general'
    },
    {
      class: 'Int',
      name: 'revision',
      hidden: true,
      reactive: false,
      section: 'general',
      transient: true,
      xxxview: {
        class: 'foam.u2.view.DualView',
        viewa: { class: 'foam.u2.IntView' },
        viewb: { class: 'foam.u2.RangeView', onKey: true }
      }
    },
    {
      class: 'String',
      name: 'preLoadScript',
      section: 'scriptSection',
      documentation: 'Script to be run before the main script, typically used to set up classes or environment variables needed by the main script.',
      reactive: false,
      preSet: function(o, n) { return n.trim(); },
      view: { class: 'foam.u2.tag.TextArea', rows: 10, cols: 60 }
    },
    {
      class: 'String',
      name: 'script',
      section: 'scriptSection',
      reactive: false,
      value: '[\n\t\n]', // Is needed so that mementoMgr doesn't get confused on the first state
      preSet: function(o, n) { return n.trim(); },
      view: { class: 'foam.u2.tag.TextArea', rows: 10, cols: 60 },
      // Serialize the script as real JSON rather than one escaped string, so
      // journals and exports show the block structure and nested code /
      // markdown strings serialize as plain strings (triple-quoted blocks
      // under a multi-line outputter). Unparseable (hand-edited) script falls
      // back to the string forms; parsers accept both shapes.
      toJSON: function(value, outputter) {
        try { return JSON.parse(value); } catch (e) {}
        // Triple-quoted output does its own escaping, and pre-escaping here
        // would hide the newlines it selects on.
        if ( outputter.multiLineOutput ) return value;
        return outputter.escape(value, true);
      },
      fromJSON: function(value, ctx, prop, json) {
        return foam.String.isInstance(value) ? value : foam.json.PrettyStrict.stringify(value);
      },
      javaJSONParser: 'foam.core.reflow.ScriptParser.instance()',
      javaFormatJSON: `
        Object v = foam.core.reflow.ScriptParser.parseData(get_(obj));
        if ( v == null ) formatter.output(get_(obj)); else formatter.output(v)
      `,
      javaObjToJSON: `
        String s = get_(obj);
        Object v = foam.core.reflow.ScriptParser.parseData(s);
        if ( v == null ) outputter.output(s); else outputter.output(v)
      `
    },
    {
      class: 'foam.dao.DAOProperty',
      name: 'history',
      label: '',
      section: 'historySection',
      transient: true,
      storageTransient: true,
      networkTransient: true,
      createVisibility: 'HIDDEN',
      visibility: 'RO',
      expression: function(name) {
        var dao = this.flowHistoryDAO;
        if ( ! dao || ! name ) return null;
        return dao.
          where(this.EQ(this.FlowHistoryRecord.OBJECT_ID, name)).
          orderBy(this.DESC(this.FlowHistoryRecord.TIMESTAMP));
      },
      view: function(_, X) {
        return { class: 'foam.core.reflow.FlowHistoryView', flowName: X.data.name };
      }
    },
    {
      class: 'Boolean',
      name: 'childLock',
      documentation: 'Toggles whether or not blocks can be added and removed from this Flow',
      section: 'general',
      readPermissionRequired: true,
      writePermissionRequired: true
    }
  ],

  static: [
    {
      name: 'systemPrompt',
      documentation: `Every flow named systemPrompt* concatenated, in name order: the
        agent's knowledge base, layered global / institution / role / personal by
        name. The naming convention belongs to Flow, so every reader of it -- the
        agent command, the WebMCP tool descriptions -- asks here.`,
      code: async function(x) {
        var self  = foam.core.reflow.Flow;
        var E     = foam.mlang.ExpressionsSingleton.create();
        var flows = (await x.flowDAO.
          orderBy(self.NAME).
          where(E.STARTS_WITH(self.NAME, 'systemPrompt')).
          select()).array;

        return flows.map(f => f.markdown()).join('\n');
      }
    }
  ],

  methods: [
    function markdown() {
      /** The flow's markdown blocks, concatenated. Flows carry documentation --
        manual pages, system prompts, MCP tool descriptions -- and every reader of
        that text used to walk the script itself. */
      var parts = [];
      try {
        JSON.parse(this.script).forEach(b => {
          var md = b?.value?.markdown;
          if ( md ) parts.push(md);
        });
      } catch (e) {
        // A hand-edited script may not parse. Documentation lookup is best
        // effort: return what we have rather than failing the caller.
      }
      return parts.join('\n\n');
    },

    {
      name: 'authorizeOnCreate',
      javaCode: `
        // noop
      `
    },
    {
      name: 'checkBypassAuthorization',
      args: 'X x',
      type: 'boolean',
      javaCode: `
        AuthService auth = (AuthService) x.get("auth");
        return auth.check(x, "*" );
      `
    },
    {
      name: 'authorizeOnRead',
      javaCode: `
        User user = ((Subject) x.get("subject")).getUser();
        if ( getCreatedBy() == user.getId() ) return;
        if ( checkBypassAuthorization(x) ) return;

        if ( getAccessLevel() == FlowAccess.PRIVATE ) throw new AuthorizationException();

        if ( getAccessLevel() == FlowAccess.SHARED ) {
          // check user accesss
          if ( getSpecifiedUserAccess() != null ) {
            var hasUserAccess = Arrays.stream(getSpecifiedUserAccess()).anyMatch(o ->
              ((UserFlowAccess) o).getUserId() == user.getId() &&
              (
                ((UserFlowAccess) o).getAccessLevel() == foam.core.reflow.FlowAccess.PUBLIC_RO ||
                ((UserFlowAccess) o).getAccessLevel() == foam.core.reflow.FlowAccess.PUBLIC_RW
              )
            );
            if ( hasUserAccess ) return;
          }

          // check role access
          throw new AuthorizationException();
        }
      `
    },
    {
      name: 'authorizeOnUpdate',
      javaCode: `
        // The copy being saved comes from the caller, so it cannot vouch for itself: the
        // write rules are read from the flow as stored. A save that also changes who can
        // reach the flow (its access level, creator or access list) is for the stored
        // creator or an admin only, so an editor of a PUBLIC_RW flow can change its blocks
        // but cannot make it PRIVATE.
        Flow stored = (Flow) oldObj;
        stored.authorizeWrite(x);
        if ( ! changesAccess(stored) ) return;

        User user = ((Subject) x.get("subject")).getUser();
        if ( stored.getCreatedBy() == user.getId() || checkBypassAuthorization(x) ) return;
        throw new AuthorizationException();
      `
    },
    {
      name: 'changesAccess',
      type: 'Boolean',
      args: 'Flow stored',
      documentation: 'True when this copy changes who can reach the flow compared with stored.',
      javaCode: `
        return ACCESS_LEVEL.compare(this, stored) != 0
          || CREATED_BY.compare(this, stored) != 0
          || SPECIFIED_USER_ACCESS.compare(this, stored) != 0;
      `
    },
    {
      name: 'authorizeOnDelete',
      javaCode: 'authorizeWrite(x);'
    },
    {
      name: 'authorizeWrite',
      args: 'X x',
      documentation: `Throws unless the user in x may change this flow: its creator, an admin,
        everyone on a PUBLIC_RW flow, or a user listed with PUBLIC_RW on a SHARED flow.
        PRIVATE and PUBLIC_RO flows refuse everyone else.`,
      javaCode: `
        User user = ((Subject) x.get("subject")).getUser();
        if ( getCreatedBy() == user.getId() ) return;
        if ( checkBypassAuthorization(x) ) return;

        if ( getAccessLevel() == FlowAccess.PRIVATE || getAccessLevel() == FlowAccess.PUBLIC_RO ) throw new AuthorizationException();

        if ( getAccessLevel() == FlowAccess.SHARED ) {
          // check user accesss
          if ( getSpecifiedUserAccess() != null ) {
            var hasUserAccess = Arrays.stream(getSpecifiedUserAccess()).anyMatch(o ->
              ((UserFlowAccess) o).getUserId() == user.getId() && ((UserFlowAccess) o).getAccessLevel() == foam.core.reflow.FlowAccess.PUBLIC_RW
            );
            if ( hasUserAccess ) return;
          }

          // check role access
          throw new AuthorizationException();
        }
      `
    }
  ],

  actions: [
    {
      name: 'reflow',
      code: function(X) {
        // 1) Allow for flowMode to be passed in
        // 2) implementation below relies on user having "menu.read.flow_" permission
        // ^ why? because we routeTo menu. Thus use "flow_" not "flow".
        // "flow" is visibile and has the ability to be granted.
        // "flow_" is not visible and used here as a view only
        var mode = X.flowMode || X.config?.flowMode || 'PRESENTATION';
        X.routeTo('flow_/' + encodeURIComponent(this.name) + '?flowMode=' + mode);
      },
      isAvailable: function() {
        // Disable in Reflow, but enable in DAOController (because already in reflow)
        return ! this.__context__.flow;
      }
    }
  ]
});
