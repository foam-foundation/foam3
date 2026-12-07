/**
 * @license
 * Copyright 2024 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow',
  name: 'Block',
  extends: 'foam.u2.Accordion',
  implements: [ 'foam.core.reflow.Flowable' ],

  mixins: [ 'foam.u2.StyleConfigurator' ],

  requires: [
    'foam.u2.WrapperNode',
    'foam.core.reflow.TreeCellFormatter'
  ],

  imports: [ 'data', 'showPrompts', 'addToScope', 'selected', 'commandDAO', 'isChildLocked?' ],

  exports: [ 'addValue', 'log', 'out', 'as block' ],

  css: `
    << {
      padding: 4px;
    }
    <<:not(<<hidePrompts) {
      border-bottom: 1px solid $borderLight;
    }
    <<output {
      overflow-x: auto;
    }
    <<hidePrompts <<toolbar {
      display: none;
    }
    <<prompt {
      display: flex;
      font-weight: bold;
      height: 20px;
      align-items: center;
    }
    << span .property-cmd { width: inherit; }
    << .foam-u2-TextField-cmd, << .foam-u2-ReadWriteView .foam-u2-TextField {
      border: none;
      height: 20px;
    }
    div.foam-core-reflow-Console-CONSOLE <<.block:hover:not(:has(.block:hover)) {
      background: $backgroundSecondary; }
    << .foam-u2-ReadWriteView { padding-right: 8px; }
    <<content {
      overflow-x: auto;
      width: 100%;
      height: fit-content;
      overflow-y: hidden;
    }
    <<.expanded > <<toolbar {
      padding: 0 0 0.8rem 16px;
    }
    <<content:has(> .foam-u2-Element-hidden) {
      display: none;
    }
    <<hidePrompts:has(> <<content > .foam-u2-Element-hidden) {
      display: none;
    }
    <<element-row-icon , <<element-row-icon svg {
      color: $textBrand;
      fill: currentColor;
      width: 24px;
      height: 24px;
    }
  `,

  sections: [
    {
      name: 'general',
      order: 100,
      properties: ['flowName', 'cmd', /*'error',*/ 'shown']
    },
    {
      name: 'titleSettings',
      order: 200,
      properties: ['border']
    }
  ],

  properties: [
    {
      name: 'flowName',
      reactive: false,
      label: 'Block Name',
      supportingLabel: 'Used to as the name for this block and as the variable name in the scope',
      // A validated property defaults its input to onKey (foam.u2.tag.Input.fromProperty),
      // which would commit a name per keystroke and fire postSet mid-word. Names are
      // committed whole.
      onKey: false,
      postSet: function(o, n) {
        // A block still being built has no Console above it yet.
        var root = this.flowRoot();
        if ( root.onBlockRenamed ) root.onBlockRenamed(this, o, n);
      },
      validateObj: function(flowName) {
        if ( ! flowName ) return;
        var root = this.flowRoot();
        if ( root.flattenFlow().filter(b => b.flowName === flowName).length > 1 )
          return 'Already used by another block.';
      }
    },
    {
      class: 'String',
      name: 'cmd',
      visibility: 'RO',
      displayWidth: 80,
      // A command is code, so every backslash in it is a real character. The
      // default JSON escape keeps an existing \" as it is, so Save wrote
      // markdown("a \"b\" c") back as markdown("a "b" c") and the block
      // failed when the flow loaded. Escaping every backslash keeps the
      // command as typed. The outputter escapes the result once more, which
      // leaves it alone: the forced pass writes only whole \\, \" and \u00XX
      // pairs, and the second pass keeps those as they are.
      toJSON: function(value, outputter) {
        return outputter.escape(value, true);
      }
    },
    [ 'value', null ],
    {
      name: 'out',
      hidden: true
    },
    {
      class: 'Boolean',
      name: 'shown',
      hidden: false
    },
    {
      class: 'Boolean',
      name: 'isLoading_',
      hidden: true,
      transient: true,
      documentation: `True while the block's command is running. Set by
        Console.eval_, so every command that awaits reports itself without
        knowing an indicator exists; the toolbar watches it through
        Console.currentBlock. Not rendered here: a block joins the flow only
        after its command finishes, so it has no DOM to show a spinner in.
        Transient -- a block's saved script and undo history describe the
        document, not what it was doing.`
    },
    {
      class: 'Boolean',
      name: 'allowLimitedEdit',
      documentation: 'When true, Block configuration remains accessible in LIMIT_EDIT_CONSOLE mode.'
    },
    {
      class: 'foam.u2.ViewSpec',
      name: 'border',
      label: 'Border Properties',
      documentation: 'DEPRECATED: USE STYLE CONFIGURATOR INSTEAD.',
      label: '',
      factory: function() { return {}; },
      preSet: function(_, n) {
        // Dont save the class so that the ViewSpec doesn't convert to a view
        // The fromJSON should handle this but the scripts dont store the class
        // so parsing ignores all the fromJSON
        if ( n.class ) delete n.class;
        return n;
      },
      view: function (_, X) {
        return {
          class: 'foam.u2.view.ViewConfiguratorView',
          data_$: X.data$.dot('borderEl_'),
          allowClassChange: false
        };
      }
    },
    {
      class: 'Class',
      name: 'borderClass',
      hidden: true,
      label: 'Border Type',
      documentation: `DEPRECATED: USE SYLE CONFIGURATOR INSTEAD.`,
    },
    {
      name: 'borderEl_',
      hidden: true
    },
    { name: 'togglerPosition', value: 'right', hidden: true },
    { name: 'expanded', value: true, hidden: true },
    {
      class: 'foam.u2.ViewSpec',
      name: 'configViewSpec',
      hidden: true,
      documentation: `Passed on to the ReactiveSectionedDetailView as config, see AbstractSectionedDetailView to learn more about configuring detail views`
    },
    {
      class: 'String',
      name: 'blockIcon',
      hidden: true,
      transient: true,
      factory: function() {
        /* ignoreWarning */
        // Split on space or parentheses to parse commands like "dao accountBalanceDAO"
        let char = this.cmd.includes("(") ? "(" : " ";
        const cmdSplit = this.cmd.split(char)

        this.commandDAO.find(cmdSplit[0]).then(c => {
          if ( c ) this.blockIcon = c.icon; // Get icon from the command
        });

        return 'rectangle'; // Default to rectangle
      }
    }
  ],

  methods: [
    function init() {
      let self = this;
      this.SUPER();
      this.content.tag(foam.u2.borders.TitleBorder, { ...this.border }, self.borderEl_$);
      this.out = this.WrapperNode.create({ parentNode: this.content }, this);
      self.borderEl_.add(this.out);
      // Since border's properties will be copied over after in includeScript, set it here
      this.onDetach(this.border$.sub(() => {
        this.borderEl_.copyFrom(this.border);
        this.maybeMigrate();
      }));
    },

    async function answer() {
      // What this block answers when an agent runs it with `ask`. The value
      // decides if it can: a Prompt answers with what the user entered.
      // Anything else answers with the text the block shows.
      if ( typeof this.value?.answer === 'function' ) return this.value.answer();

      await new Promise(function(c) { setTimeout(c, 40); });
      return this.childNodes[1].element_.innerText;
    },

    function setTitle(title) {
      if ( this.borderEl_ ) {
        this.borderEl_.title = title;
      } else {
        this.border.title = title;
      }
    },

    function render() {
      this.on('click', this.onClick);
      this.addClass('block');
      this.enableClass(this.myClass('hidePrompts'), this.showPrompts$.not());
      this.title.add(this.flowName$);
      this.rightSection.start(this.DEL, { label: '' }).
        // Moving the childLock check to del's isAvailable here will
        // cause a requireAll block to be visible when Flows are created
        show(this.isChildLocked$.map(l => ! l)).
      end();
      this.SUPER();
      this.initCSSProps(this.content);
      if ( ! this.padding_st )
        this.padding_st = '16px';
    },

    function addValue(o, skipOutput) {
      if ( ! skipOutput ) this.out.add(o);
      this.value = o;
    },

    function addFlowChild_(c) {
      this.addToScope(c);
      this.out.add(c);
    },

    function removeFlowChild_(c) {
      c.remove();
    },

    function log(...args) {
      if ( args.length == 0 ) return;
      if ( this.seen ) this.out.tag('br');
      this.seen = true;
      this.out.add(args.join(' '));
    },

    function outputJSON(json) {
      // An 'include' block marks its children childTransient: they are a copy
      // of a library flow, so saving them would freeze an old copy into this flow.
      json.outputFObject_(this, this.cls_, [
        this.FLOW_NAME, this.CMD, this.VALUE, ...( this.childTransient ? [] : [ this.FLOW_CHILDREN ] ), this.REACTIONS_, this.ALLOW_LIMITED_EDIT, this.BORDER,
        this.SHOWN, ...foam.u2.StyleConfigurator.getAxiomsByClass(foam.lang.Property).filter(p => ! p.hidden && ! p.transient)
      ]);
    },

    function treeCellFormatter(e) {
      // If it exists, delegate to value's treeCellFormatter
      if ( this.TreeCellFormatter.isInstance(this.value) ) {
        this.value.treeCellFormatter(e);

      } else { // Otherwise, get the block's icon from its command
        e.add(this.slot(function(blockIcon) {
          if ( blockIcon.startsWith("/images") ) {
            return this.E().start(foam.u2.tag.Image, {
              data: blockIcon,
              embedSVG: true
            }).addClass(this.myClass('element-row-icon')).end();
          } else {
            return this.E().start(foam.u2.tag.Image, {
              glyph: blockIcon,
              embedSVG: true
            }).addClass(this.myClass('element-row-icon')).end();
          }
        }));
      }
    }
  ],

  actions: [
    {
      name: 'del',
      label: 'Delete',
      themeIcon: 'close',
      buttonStyle: 'TERTIARY',
      size: 'SMALL',
      code: function() { this.flowRoot().deleteFlowChild(this); }
    }
  ],

  listeners: [
    function maybeMigrate() {
      // Legacy support
      if ( this.borderClass && this.borderClass !== foam.u2.borders.TitleBorder ) {
        switch ( this.borderClass ) {
          case foam.u2.borders.CardBorder:
            this.border_st = 'solid 1px $borderDefault';
            this.padding_st = '16px';
            break;
          case foam.u2.borders.BackgroundCard:
            this.background_st = this.border.backgroundColor || '$backgroundSecondary';
            this.padding_st = this.border.padding || '2.4rem';
            break;
          case foam.u2.borders.SpacingBorder:
            this.padding_st = this.border.padding || '1rem';
            break;
        }
        // After migration clear the borderClass so it is never run again on this block;
        this.borderClass = null;
      }
    },
    {
      name: 'pubUpdate',
      on: ['this.propertyChange.borderClass', 'this.propertyChange.border'],
      code: function() {
        this.flowUpdated.pub();
      }
    },
    {
      name: 'replaceBorder',
      isFramed: true,
      code: function() {
        if ( ! this.WrapperNode.isInstance(this.out) ) return;
        let el = foam.u2.borders.TitleBorder.create({...(this.border || {})}, this);
        this.borderEl_.parentNode.add(el);
        this.out.moveTo(el);
        this.borderEl_.remove();
        this.borderEl_ = el;
      }
    },
    {
      name: 'onClick',
      code: function(e) {
        this.selected = this;
        e.stopPropagation();
      }
    }
  ]
});
