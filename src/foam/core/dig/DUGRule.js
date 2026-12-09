/**
 * @license
 * Copyright 2020 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.dig',
  name: 'DUGRule',
  extends: 'foam.core.ruler.Rule',

  requires: [
    'foam.core.http.Format'
  ],

  tableColumns: [
    'name',
    'url',
    'daoKey',
    'format'
  ],

  searchColumns: [
    'name',
    'url',
    'enabled',
    'daoKey',
    'operation'
  ],

  javaImports: [
    'foam.dao.DAO',
    'foam.core.auth.AuthService',
    'foam.core.auth.AuthorizationException',
    'foam.util.SafetyUtil',
    'java.util.Base64'
  ],

  sections: [
    {
      name: 'basicInfo',
      permissionRequired: true
    },
    {
      name: '_defaultSection',
      permissionRequired: true
    },
    {
      name: 'dugInfo',
      order: 10
    }
  ],

  methods: [
    {
      name: 'authorizeOnCreate',
      javaCode: `
        var auth = (AuthService) x.get("auth");
        if ( ! auth.check(x, "rule.create") && ! auth.check(x, "dugrule.create") ) {
          throw new AuthorizationException("You do not have permission to create the rule.");
        }

        final var nspecDAO = ((DAO) x.get("AuthenticatedCSpecDAO")).inX(x);
        if ( nspecDAO == null || nspecDAO.find(getDaoKey()) == null || ( !SafetyUtil.isEmpty(getSecureDaoKey()) && nspecDAO.find(getSecureDaoKey()) == null) ) {
          throw new AuthorizationException("You do not have permission to create a rule on the specified dao.");
        }
      `
    },
    {
        name: 'evaluateBearerToken',
        type: 'String',
        javaCode: `
          switch ( getAuthType() ) {
            case BASIC:
              return Base64.getEncoder().encodeToString((getUserName()+":"+getPassword()).getBytes());
            case BEARER:
            default:
              return getBearerToken();
          }
        `
    }
  ],

  properties: [
    {
      name: 'id',
      hidden: true
    },
    {
      name: 'documentation',
      hidden: true
    },
    {
      class: 'String',
      name: 'name',
      section: 'dugInfo',
      tableWidth: 250
    },
    {
      name: 'daoKey',
      label: 'DAO',
      section: 'dugInfo',
      targetDAOKey: 'AuthenticatedCSpecDAO',
      view: function(_, X) {
        var E = foam.mlang.Expressions.create();
        return {
          class: 'foam.u2.view.RichChoiceView',
          search: true,
          sections: [
            {
              heading: 'DAO',
              dao: X.AuthenticatedCSpecDAO
                .where(E.AND(
                  E.EQ(foam.core.boot.CSpec.SERVE, true),
                  E.ENDS_WITH(foam.core.boot.CSpec.ID, 'DAO')
                ))
                .orderBy(foam.core.boot.CSpec.ID)
            }
          ]
        };
      },
      tableWidth: 150
    },
    {
      class: 'String',
      name: 'secureDaoKey',
      documentation: `
        The permissioned DAO the refind will happen on if the acting user is specified
        ie. If the DAOKey was 'localUserDAO' then the SecureDAOKey could be 'userDAO'
        DUGRule action will use daoKey if this property is not set
      `,
      label: 'Secure DAO',
      section: 'dugInfo',
      tableWidth: 150,
      targetDAOKey: 'AuthenticatedCSpecDAO',
      view: function(_, X) {
        var E = foam.mlang.Expressions.create();
        return {
          class: 'foam.u2.view.RichChoiceView',
          search: true,
          sections: [
            {
              heading: 'DAO',
              dao: X.AuthenticatedCSpecDAO
                .where(E.AND(
                  E.EQ(foam.core.boot.CSpec.SERVE, true),
                  E.ENDS_WITH(foam.core.boot.CSpec.ID, 'DAO')
                ))
                .orderBy(foam.core.boot.CSpec.ID)
            }
          ]
        };
      }
    },
    {
      name: 'ruleGroup',
      value: 'DUG',
      hidden: true
    },
    {
      name: 'priority',
      hidden: true
    },
    {
      class: 'String', // 'URL','Website', - neither of these accept a complete URI.
      name: 'url',
      label: 'URL',
      section: 'dugInfo'
    },
    {
      class: 'Enum',
      of: 'foam.box.HTTPAuthorizationType',
      name: 'authType',
      section: 'dugInfo',
    },
    {
      class: 'String',
      name: 'bearerToken',
      section: 'dugInfo',
      visibility: function(authType) {
        return authType == foam.box.HTTPAuthorizationType.BEARER ?
          foam.u2.DisplayMode.RW :
          foam.u2.DisplayMode.HIDDEN;
      }
    },
    {
      class: 'String',
      name: 'userName',
      section: 'dugInfo',
      visibility: function(authType) {
        return authType == foam.box.HTTPAuthorizationType.BASIC ?
          foam.u2.DisplayMode.RW :
          foam.u2.DisplayMode.HIDDEN;
      }
    },
    {
      class: 'Password',
      name: 'password',
      section: 'dugInfo',
      visibility: function(authType) {
        return authType == foam.box.HTTPAuthorizationType.BASIC ?
          foam.u2.DisplayMode.RW :
          foam.u2.DisplayMode.HIDDEN;
      }
    },
    {
      class: 'foam.lang.Enum',
      of: 'foam.core.http.Format',
      name: 'format',
      value: foam.core.http.Format.JSON,
      tableWidth: 100,
      section: 'dugInfo',
      readVisibility: 'HIDDEN',
      view: {
        class: 'foam.u2.view.ChoiceView',
        choices: [
          ['JSON', 'JSON'],
          ['XML',  'XML']
        ],
        placeholder: '--'
      },
    },
    {
      name: 'enabled',
      value: true,
      section: 'basicInfo'
    },
    {
      name: 'async',
      value: true,
    },
    {
      name: 'action',
      documentation: `All DUGRules use the same rule action, so a default one is created on demand instead of being configured`,
      section: 'dugInfo',
      view: { class: 'foam.u2.tag.TextArea' },
      javaGetter: `
        DUGRuleAction action = new DUGRuleAction();
        action.setUrl(getUrl());
        action.setBearerToken(getBearerToken());
        action.setFormat(getFormat());
        return action;
      `
    },
    {
      name: 'after',
      value: true,
      section: 'basicInfo',
      hidden: true
    },
    {
      name: 'predicate',
      hidden: true,
      section: 'basicInfo',
      // FIX ME: Currently the front end does not load this correctly, causing incorrect values to be saved with each update.
      networkTransient: true
    },
    {
      name: 'validity',
      hidden: true
    },
    {
      name: 'saveHistory',
      hidden: true
    },
    {
      name: 'operation',
      hidden: true,
      value: 'CREATE_OR_UPDATE'
    },
    {
      name: 'debug',
      hidden: true
    },
    {
      name: 'lifecycleState',
      hidden: true
    },
    {
      name: 'createdByAgent',
      hidden: true
    },
    {
      class: 'Reference',
      of: 'foam.core.auth.User',
      name: 'actingUser',
      writePermissionRequired: true,
      readPermissionRequired: true,
      section: 'dugInfo'
    },
    {
      class: 'Boolean',
      name: 'actAsUser',
      section: 'dugInfo',
      writePermissionRequired: true,
      readPermissionRequired: true,
      value: true
    },
    {
      name: 'createdBy',
      section: 'basicInfo'
    },
    {
      name: 'spid',
      value: ""
    }
  ]
});
