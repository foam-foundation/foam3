/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.cmd',
  name: 'DAOCitationView',
  extends: 'foam.u2.CitationView',

  documentation: `
    Card version of DAORowView, for the DAOS command. Shows a served DAO's
    name, description and keywords; clicking the card runs "dao <name>" and
    the "..." menu at the top right runs the same "dao" plus "add",
    "upload", "describe" and "api", like the DAORowView row.

    The top border colour comes from the package of the DAO's model, so
    foam.core.auth DAOs share one colour and foam.core.boot DAOs another.
  `,

  requires: [
    'foam.core.reflow.FlowDocumentCitationView',
    'foam.u2.view.OverlayActionListView'
  ],

  imports: [ 'eval_', 'scope?' ],

  css: `
    << {
      background: $white;
      border-radius: 4px;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
      border: 1px solid $borderLight;
      border-top-width: 4px;
      cursor: pointer;
      transition: all 0.2s ease;
      padding: 4px 8px 6px 8px;
      width: 330px;
      height: 160px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
    }
    <<:hover {
      box-shadow: 0 4px 8px rgba(0, 0, 0, 0.15);
      transform: translateY(-2px);
    }
    <<header {
      display: flex;
      align-items: center;
      border-bottom: 2px solid $borderDefault;
      flex-shrink: 0;
    }
    <<title {
      color: $textDefault;
      font-size: large;
      font-weight: bold;
      padding: 4px;
      flex: 1;
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    <<model {
      color: $textTertiary;
      font-size: 12px;
      padding: 2px 4px 0;
      flex-shrink: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    <<description {
      color: $textTertiary;
      font-size: 14px;
      line-height: 20px;
      padding: 4px 4px 0;
      min-height: 0;
      overflow: hidden;
      white-space: normal;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 4;
      line-clamp: 4;
    }
    <<keywords {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin-top: auto;
      max-height: 22px;
      overflow: hidden;
      padding: 4px;
      flex-shrink: 0;
    }
    <<keyword {
      color: $textTertiary;
      font-size: 12px;
      background-color: $grey100;
      padding: 2px 6px;
      border-radius: 10px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 16px;
      max-width: 98px;
    }
  `,

  messages: [
    { name: 'NO_DESC_MSG', messageMap: { en: 'No description', fr: 'Pas de description' } }
  ],

  properties: [
    {
      class: 'FObjectProperty',
      of: 'foam.core.boot.CSpec',
      name: 'data',
      documentation: 'The CSpec of a served DAO, as selected by the DAOS command.'
    },
    {
      class: 'String',
      name: 'ofId',
      documentation: 'Id of the DAO\'s model, e.g. foam.core.auth.User for userDAO. Not on the CSpec, so read from the DAO\'s "of".',
      factory: function() {
        var dao = this.__context__[this.data.name] || this.scope?.[this.data.name];
        return dao?.of?.id || '';
      }
    },
    {
      class: 'Boolean',
      name: 'uploadAvailable',
      documentation: 'True when the "upload" command exists; hides the Upload menu item otherwise.'
    },
    {
      class: 'String',
      name: 'shortName',
      documentation: 'The DAO name without its "DAO" suffix, e.g. "user" for userDAO, which is what the Reflow commands take.',
      expression: function(data$name) {
        return data$name && data$name.endsWith('DAO') ? data$name.substring(0, data$name.length - 3) : data$name;
      }
    }
  ],

  methods: [
    function render() {
      var self = this;
      var pkg  = this.ofId ? this.ofId.substring(0, this.ofId.lastIndexOf('.')) : '';

      this
        .addClass()
        .attrs({ role: 'button', tabindex: 0 })
        .style({ 'border-top-color': this.FlowDocumentCitationView.categoryColor(pkg) })
        .on('click', this.daoFn)
        .on('keydown', function(e) {
          if ( e.target === self.el_() && ( e.key === 'Enter' || e.key === ' ' ) ) self.daoFn(e);
        })
        .start()
          .addClass(this.myClass('header'))
          .start()
            .addClass(this.myClass('title'))
            .attrs({ title: this.data.name })
            .add(this.shortName)
          .end()
          .tag(this.OverlayActionListView, {
            label:            '...',
            data:             [ this.BROWSE, this.ADD_NEW, this.UPLOAD, this.DESCRIBE, this.API ],
            obj:              this,
            buttonStyle:      'TERTIARY',
            showDropdownIcon: false
          })
        .end()
        .start()
          .addClass(this.myClass('model'))
          .attrs({ title: this.ofId })
          .add(this.ofId)
        .end()
        .start()
          .addClass(this.myClass('description'))
          .attrs({ title: this.data.description || '' })
          .add(this.data.description || this.NO_DESC_MSG)
        .end()
        .start()
          .addClass(this.myClass('keywords'))
          .forEach(this.data.keywords || [], function(keyword) {
            this.start().addClass(self.myClass('keyword')).attrs({ title: keyword }).add(keyword).end();
          })
        .end();
    }
  ],

  listeners: [
    function daoFn(e) { e.preventDefault(); this.browse(); }
  ],

  // These are the items in the "..." menu. Opening the menu or picking an
  // item does not also run the card's "dao <name>": OverlayActionListView
  // and the item buttons both extend foam.u2.tag.Button, whose click
  // listener stops the event bubbling up to the card.
  actions: [
    {
      // Runs "dao <name>", the same as clicking the row or card; listed
      // in the menu so users who don't think to click can still find it.
      name: 'browse',
      code: function() { this.eval_(`dao ${this.shortName}`); }
    },
    {
      name: 'addNew',
      label: 'Add',
      code: function() { this.eval_(`add ${this.shortName}`); }
    },
    {
      name: 'upload',
      isAvailable: function(uploadAvailable) { return uploadAvailable; },
      code: function() { this.eval_(`upload ${this.shortName}`); }
    },
    {
      name: 'describe',
      code: function() { this.eval_('describe(' + this.ofId + ')'); }
    },
    {
      name: 'api',
      label: 'API',
      code: function() { this.eval_('api("' + this.data.name + '")'); }
    }
  ]
});
