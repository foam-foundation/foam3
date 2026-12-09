/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow',
  name: 'FlowDocumentGroupingList',
  extends: 'foam.u2.GridGroupingDAOList',

  documentation: `
    The Knowledge Base list, also used by the Flows command: flows grouped by
    category, with a jump button
    per category. Each button carries a dot in its category's colour, the same
    colour as the top edge of that category's cards, so the eye can match a
    button to its section.

    A Cards / Rows switch at the right of the jump buttons flips every group
    between FlowDocumentCitationView cards and full-width FlowRowView rows,
    which fit more documents on a screen. The browser remembers the choice,
    so a user who picks Rows sees Rows the next time they open the page or
    run Flows; both share the one setting.
  `,

  imports: [ 'window' ],

  requires: [
    'foam.core.reflow.Flow',
    'foam.core.reflow.FlowDocumentCitationView',
    'foam.core.reflow.cmd.FlowRowView'
  ],

  css: `
    <<group-nav {
      margin-left: -12px;
      padding: 0px 0px 12px 0px;
    }
    
    <<group-nav-dot {
      width: 0.9rem;
      height: 0.9rem;
      border-radius: 50%;
      flex-shrink: 0;
    }
    <<rows <<grid {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    <<view-toggle {
      display: inline-flex;
      margin-left: auto;
    }
    <<view-toggle <<group-nav-item {
      border-radius: 0;
    }
    <<view-toggle <<group-nav-item:first-child {
      border-radius: 1.8rem 0 0 1.8rem;
    }
    <<view-toggle <<group-nav-item:last-child {
      border-radius: 0 1.8rem 1.8rem 0;
      border-left: none;
    }
    <<view-toggle <<selected {
      background: $backgroundHover;
      font-weight: bold;
    }
  `,

  messages: [
    { name: 'CARDS_LABEL', messageMap: { en: 'Cards', fr: 'Cartes' } },
    { name: 'ROWS_LABEL',  messageMap: { en: 'Rows',  fr: 'Lignes' } }
  ],

  properties: [
    [ 'showGroupNav', true ],
    {
      class: 'Boolean',
      name: 'showRows',
      documentation: `
        False shows each document as a card, true as a full-width row. Kept
        in the browser's localStorage under foam.reflow.knowledgeBase.showRows,
        which holds the string "true" or "false".
      `,
      factory: function() {
        return this.window.localStorage['foam.reflow.knowledgeBase.showRows'] === 'true';
      },
      postSet: function(_, n) {
        this.window.localStorage['foam.reflow.knowledgeBase.showRows'] = n;
        this.update();
      }
    },
    {
      class: 'Boolean',
      name: 'hideKnowledgeKeyword',
      value: true,
      documentation: 'Passed to every card and row. The Flows command sets it false so the "knowledge" chip shows.'
    },
    {
      name: 'rowView',
      documentation: `
        Follows showRows, so the Knowledge Base menu must not set rowView
        itself: a value from the menu journal would pin one view and the
        Cards / Rows switch would stop working.
      `,
      expression: function(showRows, hideKnowledgeKeyword) {
        return {
          class: showRows ? this.FlowRowView : this.FlowDocumentCitationView,
          hideKnowledgeKeyword: hideKnowledgeKeyword
        };
      }
    },
    {
      name: 'order',
      // Categories, and the documents of each in reading order, which is name
      // order. Set here, not in the menu journal: a ThenBy read from JSON keeps
      // its head and tail as plain maps, which cannot sort.
      factory: function() { return this.THEN_BY(this.Flow.CATEGORY, this.Flow.NAME); }
    }
  ],

  methods: [
    function render() {
      this.SUPER();
      this.enableClass(this.myClass('rows'), this.showRows$);
    },

    function renderGroupNav(nav, groups) {
      this.SUPER(nav, groups);
      var self = this;
      nav.start()
        .addClass(this.myClass('view-toggle'))
        .forEach([ [ false, this.CARDS_LABEL ], [ true, this.ROWS_LABEL ] ], function(opt) {
          this.start('button')
            .attrs({ type: 'button' })
            .addClass(self.myClass('group-nav-item'))
            .enableClass(self.myClass('selected'), self.showRows$.map(r => r === opt[0]))
            .add(opt[1])
            .on('click', () => self.showRows = opt[0])
          .end();
        })
      .end();
    },

    function renderGroupNavItem(button, g) {
      button.start('span')
        .addClass(this.myClass('group-nav-dot'))
        .style({ background: this.FlowDocumentCitationView.categoryColor(g.group) })
      .end();
      this.SUPER(button, g);
    }
  ]
});
