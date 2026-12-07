/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.cmd',
  name: 'DAOListView',
  extends: 'foam.u2.View',

  documentation: `
    The DAOS command's list of served DAOs, with a Cards / Rows switch at the
    top right. Cards are DAOCitationViews; rows are full-width DAORowViews,
    which fit more DAOs on a screen. The browser remembers the choice, so a
    user who picks Rows sees Rows the next time they run DAOS.

    A CSpec whose DAO is not in the context, or has no model, is left out:
    neither view can describe it or open it.
  `,

  requires: [
    'foam.core.reflow.cmd.DAOCitationView',
    'foam.core.reflow.cmd.DAORowView',
    'foam.lang.SimpleSlot'
  ],

  imports: [ 'scope', 'window' ],

  css: `
    <<toggle {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 16px;
    }
    <<toggle-button {
      min-height: 2.8rem;
      padding: 0 1.2rem;
      border: 1px solid $borderLight;
      background: $backgroundDefault;
      color: $textDefault;
      cursor: pointer;
    }
    <<toggle-button:first-child {
      border-radius: 1.4rem 0 0 1.4rem;
    }
    <<toggle-button:last-child {
      border-radius: 0 1.4rem 1.4rem 0;
      border-left: none;
    }
    <<toggle-button:hover {
      background: $backgroundHover;
    }
    <<selected {
      background: $backgroundHover;
      font-weight: bold;
    }
    <<cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, 330px);
      gap: 16px;
      margin-bottom: 8px;
    }
    <<rows {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-bottom: 8px;
    }
  `,

  messages: [
    { name: 'CARDS_LABEL', messageMap: { en: 'Cards',    fr: 'Cartes' } },
    { name: 'ROWS_LABEL',  messageMap: { en: 'Rows',     fr: 'Lignes' } },
    { name: 'SELECTED',    messageMap: { en: 'selected', fr: 'sélectionnés' } }
  ],

  properties: [
    {
      class: 'foam.dao.DAOProperty',
      name: 'data',
      documentation: 'CSpecs of the served DAOs to list.'
    },
    {
      class: 'Boolean',
      name: 'uploadAvailable',
      documentation: 'True when the "upload" command exists; passed to every card and row to show or hide Upload.'
    },
    {
      class: 'Boolean',
      name: 'showRows',
      documentation: `
        False shows each DAO as a card, true as a full-width row. Kept in the
        browser's localStorage under foam.reflow.daos.showRows, which holds
        the string "true" or "false".
      `,
      factory: function() {
        return this.window.localStorage['foam.reflow.daos.showRows'] === 'true';
      },
      postSet: function(_, n) {
        this.window.localStorage['foam.reflow.daos.showRows'] = n;
      }
    }
  ],

  methods: [
    function render() {
      var self = this;

      this
        .addClass()
        .start()
          .addClass(this.myClass('toggle'))
          .forEach([ [ false, this.CARDS_LABEL ], [ true, this.ROWS_LABEL ] ], function(opt) {
            this.start('button')
              .attrs({ type: 'button' })
              .addClass(self.myClass('toggle-button'))
              .enableClass(self.myClass('selected'), self.showRows$.map(r => r === opt[0]))
              .add(opt[1])
              .on('click', () => self.showRows = opt[0])
            .end();
          })
        .end()
        .add(this.dynamic(function(showRows) {
          var count = self.SimpleSlot.create({ value: 0 });
          this
            .start()
              .addClass(self.myClass(showRows ? 'rows' : 'cards'))
              .select(self.data, function(n) {
                var dao = self.__context__[n.name] || self.scope[n.name];
                if ( ! dao ) {
                  console.error('Unknown DAO:', n.name);
                  return;
                }
                if ( ! dao.of ) {
                  console.log('Bad DAO:', n.name);
                  return;
                }
                count.value++;
                this.tag(showRows ? self.DAORowView : self.DAOCitationView, {
                  data:             n,
                  uploadAvailable$: self.uploadAvailable$
                });
              })
            .end()
            .start('b').add(count, ' ', self.SELECTED).end();
        }));
    }
  ]
});
