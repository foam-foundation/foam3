/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.cmd',
  name: 'DAORowView',
  extends: 'foam.u2.View',

  documentation: `
    One full-width row of the DAOS command's list (DAOListView's Rows mode): a served DAO's name and
    description, with its CSpec keywords on a second line when it has any.
    Clicking the row runs "dao <name>" and the "..." menu at the right runs
    the same "dao" plus "add", "upload", "describe" and "api". The DAO's
    model id, e.g. foam.core.auth.User, is the name's tooltip rather than its
    own text. Laid out like FlowRowView, so the two lists look alike.

    The coloured bullet before the name comes from the package of the DAO's
    model, so foam.core.auth DAOs share one colour and foam.core.boot DAOs
    another. It is the same colour DAOCitationView uses for that DAO's card.
  `,

  requires: [
    'foam.core.reflow.FlowDocumentCitationView',
    'foam.u2.view.OverlayActionListView'
  ],

  imports: [ 'eval_', 'scope?' ],

  css: `
    << {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      width: 100%;
      box-sizing: border-box;
      background: $white;
      padding: 4px 8px;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    <<:hover {
      background: $grey50;
    }
    <<bullet {
      flex: 0 0 10px;
      height: 10px;
      border-radius: 50%;
      margin: 5px -4px 0 0; /* centres it on the first line, which is 20px tall */
    }
    <<body {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    <<line {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }
    <<title {
      color: $textDefault;
      font-weight: bold;
      line-height: 20px;
      flex: 0 0 200px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    <<description {
      color: $textTertiary;
      font-size: 14px;
      line-height: 20px;
      flex: 1;
      min-width: 0;
      overflow: hidden;
      white-space: normal;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
    }
    <<keywords {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    <<keyword {
      color: $textTertiary;
      font-size: 12px;
      background-color: $grey100;
      padding: 2px 6px;
      border-radius: 10px;
      white-space: nowrap;
      line-height: 16px;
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
      documentation: 'The CSpec of a served DAO, as listed by DAOListView.'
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
        .on('click', this.daoFn)
        .on('keydown', function(e) {
          if ( e.target === self.el_() && ( e.key === 'Enter' || e.key === ' ' ) ) self.daoFn(e);
        })
        .start()
          .addClass(this.myClass('bullet'))
          .style({ background: this.FlowDocumentCitationView.categoryColor(pkg) })
        .end()
        .start()
          .addClass(this.myClass('body'))
          .start()
            .addClass(this.myClass('line'))
            .start()
              .addClass(this.myClass('title'))
              .attrs({ title: this.ofId })
              .add(this.shortName)
            .end()
            .start()
              .addClass(this.myClass('description'))
              .attrs({ title: this.data.description || '' })
              .add(this.data.description || this.NO_DESC_MSG)
            .end()
          .end()
          .callIf(this.data.keywords && this.data.keywords.length, function() {
            this.start()
              .addClass(self.myClass('keywords'))
              .forEach(self.data.keywords, function(keyword) {
                this.start().addClass(self.myClass('keyword')).add(keyword).end();
              })
            .end();
          })
        .end()
        .tag(this.OverlayActionListView, {
          label:            '...',
          data:             [ this.BROWSE, this.ADD_NEW, this.UPLOAD, this.DESCRIBE, this.API ],
          obj:              this,
          buttonStyle:      'TERTIARY',
          showDropdownIcon: false
        });
    }
  ],

  listeners: [
    function daoFn(e) { e.preventDefault(); this.browse(); }
  ],

  // These are the items in the "..." menu. Opening the menu or picking an
  // item does not also run the row's "dao <name>": OverlayActionListView
  // and the item buttons both extend foam.u2.tag.Button, whose click
  // listener stops the event bubbling up to the row.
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
