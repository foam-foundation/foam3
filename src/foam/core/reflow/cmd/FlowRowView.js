/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.cmd',
  name: 'FlowRowView',
  extends: 'foam.u2.View',

  documentation: `
    One full-width row listing a flow: its name, description and test status,
    with its keywords on a second line. Used by the Flows command and by the
    Knowledge Base's Rows mode. Clicking the row, or Load in the "..." menu at
    the right, opens the flow. The flow's category, e.g. "Guides", is the
    name's tooltip rather than its own text.

    On the Knowledge Base page a keyword chip adds that keyword to the page's
    search, as it does on a card. Inside a Reflow console, e.g. the Flows
    command, there is no such search, so the chips are plain labels.

    The coloured bullet before the name comes from the flow's category. It
    is the same colour FlowDocumentCitationView uses for that flow's card.
  `,

  requires: [
    'foam.core.reflow.FlowDocumentCitationView',
    'foam.u2.view.OverlayActionListView'
  ],

  imports: [ 'eval_?', 'routeTo?' ],

  css: `
    << {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      width: 100%;
      box-sizing: border-box;
      background: $backgroundDefault;
      padding: 4px 8px;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    <<:hover {
      background: $backgroundSecondary;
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
    <<status {
      font-size: 12px;
      line-height: 20px;
      flex: 0 0 auto;
      white-space: nowrap;
    }
    <<keywords {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    <<keyword {
      color: $textTertiary;
      font-size: 12px;
      background-color: $backgroundTertiary;
      padding: 2px 6px;
      border-radius: 10px;
      white-space: nowrap;
      line-height: 16px;
    }
    <<keyword-link:hover {
      color: $textDefault;
    }
  `,

  messages: [
    { name: 'NO_DESC_MSG', messageMap: { en: 'No description', fr: 'Pas de description' } }
  ],

  properties: [
    {
      class: 'FObjectProperty',
      of: 'foam.core.reflow.Flow',
      name: 'data'
    },
    {
      class: 'Boolean',
      name: 'hideKnowledgeKeyword',
      value: true,
      documentation: `
        Leaves out the "knowledge" keyword chip. Every Knowledge Base document
        carries that keyword, since it is what the Knowledge Base menu selects
        on, so there the chip says nothing. The Flows command lists every flow
        and turns this off, so the chip shows which flows are in the
        Knowledge Base.
      `
    }
  ],

  methods: [
    function render() {
      var self = this;
      var flow = this.data;

      this
        .addClass()
        .attrs({ role: 'button', tabindex: 0 })
        .on('click', this.loadFn)
        .on('keydown', function(e) {
          if ( e.target === self.el_() && ( e.key === 'Enter' || e.key === ' ' ) ) self.loadFn(e);
        })
        .start()
          .addClass(this.myClass('bullet'))
          .style({ background: this.FlowDocumentCitationView.categoryColor(flow.category) })
        .end()
        .start()
          .addClass(this.myClass('body'))
          .start()
            .addClass(this.myClass('line'))
            .start()
              .addClass(this.myClass('title'))
              .attrs({ title: flow.category || '' })
              .add(flow.name)
            .end()
            .start()
              .addClass(this.myClass('description'))
              .attrs({ title: flow.description || '' })
              .add(flow.description || this.NO_DESC_MSG)
            .end()
            .callIf(flow.status, function() {
              this.start()
                .addClass(self.myClass('status'))
                .call(function() { flow.STATUS.tableCellFormatter.f.call(this, flow.status); })
              .end();
            })
          .end()
          .call(function() { self.renderKeywords(this); })
        .end()
        .tag(this.OverlayActionListView, {
          label:            '...',
          data:             [ this.LOAD_FLOW ],
          obj:              this,
          buttonStyle:      'TERTIARY',
          showDropdownIcon: false
        });
    },

    function renderKeywords(e) {
      var self      = this;
      var keywords  = ( this.data.keywords || [] ).filter(k => ! this.hideKnowledgeKeyword || k !== 'knowledge');
      var clickable = ! this.eval_ && this.routeTo;
      if ( ! keywords.length ) return;

      e.start()
        .addClass(this.myClass('keywords'))
        .forEach(keywords, function(keyword) {
          this.start()
            .addClass(self.myClass('keyword'))
            .callIf(clickable, function() {
              this
                .addClass(self.myClass('keyword-link'))
                .on('click', function(evt) {
                  evt.preventDefault();
                  evt.stopPropagation();
                  self.FlowDocumentCitationView.searchKeyword(self.routeTo, keyword);
                });
            })
            .add(keyword)
          .end();
        })
      .end();
    }
  ],

  listeners: [
    function loadFn(e) { e.preventDefault(); this.loadFlow(); }
  ],

  // These are the items in the "..." menu. Opening the menu or picking an
  // item does not also load the flow a second time: OverlayActionListView
  // and the item buttons both extend foam.u2.tag.Button, whose click
  // listener stops the event bubbling up to the row.
  actions: [
    {
      // Opens the flow, the same as clicking the row; listed in the menu so
      // users who don't think to click can still find it. Not named "load",
      // which would replace foam.u2.Element's own load().
      //
      // Inside a Reflow console, e.g. the Flows command, it runs
      // load("<name>") in that console. The Knowledge Base page has no
      // console and so no eval_, so there it routes to flow_/<name> the way
      // a FlowDocumentCitationView card does.
      name: 'loadFlow',
      label: 'Load',
      code: function(X) {
        if ( this.eval_ ) {
          this.eval_('load("' + this.data.name + '")');
          return;
        }
        var mode = X.flowMode || X.config?.flowMode || 'PRESENTATION';
        X.routeTo('flow_/' + encodeURIComponent(this.data.name) + '?flowMode=' + mode);
      }
    }
  ]
});
