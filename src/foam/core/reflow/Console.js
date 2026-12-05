/* eslint-disable no-with */
/**
 * @license
 * Copyright 2024 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// Bugs:
//  - Command.execute_ Action doesn't work in TableView because it has the wrong Context

// Features:
//  ? how are Commands different than flows?
// ???: Would it be better to have compose rather than mixing Flowable?
// TODO: user-select: none; to avoid cut&paste when not appropriate
// input multichoice on multiple lines
// store response in 'ask' commands for easier debugging

foam.CLASS({
  package: 'foam.core.reflow',
  name: 'ReflowHeader',
  extends: 'foam.u2.View',

  requires: [
    'foam.u2.dialog.ConfirmationModal',
    'foam.log.LogLevel',
    'foam.u2.view.OverlayActionListView',
    'foam.core.reflow.FlowMode',
  ],

  imports: [
    'mementoMgr',
    'notify',
    'stack'
  ],

  messages: [
    { name: 'PROVIDE_NAME', message: 'Please provide a name to save your Flow' },
  ],

  css: `
    <<navigator {
      display: flex;
      align-items: center;
      color: $textSecondary;
      gap: 4px;
    }
    <<header-container {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    <<chevron {
      color: $textSecondary;
    }
    <<title input {
      border: none;
      color: $textDefault;
    }
    <<title .foam-u2-TextInputCSS::placeholder {
      color: $textDefault;
      opacity: 1;
    }
    <<header-actions {
      display: flex;
      gap: 5px;
      align-items: center;
    }
    <<save-text {
      color: $textSecondary;
    }
    << .foam-u2-view-OverlayActionListView {
      color: $textDefault;
    }

    <<separator {
      display: inline-block;
      width: 1px;
      height: 30px;
      background: $backgroundTertiary;
      margin: 0 8px;
    }

    <<name { width: 230px; }

    <<name::placeholder {
      font-style: italic;
    }
  `,

  properties: [
    'showPrompts'
  ],

  methods: [
    function render() {
      let self = this;
      // Hide HOME button in limited edit console mode
      const isLimitedEditConsole = this.data.flowMode.isLimitedEditMode && this.data.flowMode.showsPrompts;

      var fullVersion = this.data.value.dynamic(function(version, revision) {
        this.add(`v${version}.${revision}`);
      });

      this.addClass()
        .start()
          .addClass(this.myClass('header-container'))
          .start().addClass(this.myClass('navigator'))
            .tag(self.HOME)
            .start(foam.u2.tag.Image, {
              glyph: 'rightChevron',
              embedSVG: true
            }).addClass(this.myClass('chevron')).end()
            .start('div', {}, this.data.titlePrefix$).end()
            .start('span').addClass(this.myClass('title'))
              .start({
                class: 'foam.u2.TextField',
                data$: this.data.value.name$,
                displayWidth: 70,
                placeholder: 'Unnamed',
                onKey: false
              })
                .addClass(this.myClass('name'))
              .end()
            .end()
            .start().add(fullVersion).end()
            .start('div', {}, this.data.titleSuffix$).end()
          .end()

          .start().addClass(this.myClass('header-actions'))
            .startContext({ data: this })
              .tag(this.UNDO)
              .tag(this.REDO)
            .endContext()
            .start('span').addClass(this.myClass('separator')).end()
            .startContext({data: this})
              .tag(this.SAVE)
              .tag(this.OverlayActionListView, {
                label: 'More',
                data: isLimitedEditConsole ? [this.CANCEL] : [this.BENCHMARK, this.EXPORT_TO_PDF, this.RESET, this.CANCEL, this.CLEAR],
                obj: this,
                buttonStyle: 'SECONDARY',
                size: 'SMALL',
                themeIcon: 'dropdown',
                isIconAfter: true,
                showDropdownIcon: false,
                horizontal: false
              })
              .start('span').addClass(this.myClass('separator')).end()
              .tag(this.FULL_SCREEN, { themeIcon$: self.data.flowMode$.map(c => c.fullscreenIcon) })
              .tag(this.GRAPH_MODE)
            .endContext()
            // callIf(this.data.showPrompts$, function() {
            //   this.start().addClass(self.myClass('save-text'))
            //     .add('The Flow is saved automatically')
            //   .end();
            // })
          .end()
        .end();
    }
  ],

  actions: [
    {
      name: 'home',
      label: '',
      buttonStyle: foam.u2.ButtonStyle.TERTIARY,
      themeIcon: 'boldHome',
      size: 'SMALL',
      code: function(X) {
        this.showNav = true;
        X.pushDefaultMenu();
      }
    },
    {
      name: 'edit',
      label: 'Edit View',
      buttonStyle: foam.u2.ButtonStyle.SECONDARY,
      size: 'SMALL',
      isAvailable: function(showPrompts) {
        return ! showPrompts;
      },
      code: function() {
        var target = this.data.flowMode.getToggleTarget();
        if ( target ) {
          this.data.flowMode = target;
        }
        this.data.showPrompts = true;
      }
    },
    {
      name: 'cancel',
      label: 'Undo Changes',
      buttonStyle: foam.u2.ButtonStyle.SECONDARY,
      size: 'SMALL',
      themeIcon: 'close',
      isEnabled: function(data$value$revision) {
        return data$value$revision;
      },
      confirmationView: function(X, data) {
        return data.ConfirmationModal.create({
          primaryAction: this.clone().copyFrom({ label: 'Yes, Confirm' }),
          data: data,
          modalStyle: 'DESTRUCTIVE',
          title: 'Undo Changes',
          maxWidth: '35vw',
          closeable: false
        }).add('This will remove all unsaved changes made to the document.')
      },
      code: function() {
        this.mementoMgr.undoAll();
      }
    },
    {
      name: 'save',
      label: 'Save',
      buttonStyle: foam.u2.ButtonStyle.PRIMARY,
      size: 'SMALL',
      isEnabled: function(data$flowErrors_, data$isLoading_) {
        return ! data$flowErrors_ && ! data$isLoading_;
      },
      isAvailable: function(showPrompts) {
        return showPrompts;
      },
      code: function() {
        if ( this.data.value.name ) {
          return this.data.eval_(`save ${this.data.value.name}`);
        } else {
          // Using error message instead of disabling the save button to provide users feedback on why it’s not working.
          this.notify(this.PROVIDE_NAME, '', this.LogLevel.ERROR, true);
        }
      }
    },
    {
      name: 'clear',
      label: 'Clear Document',
      buttonStyle: foam.u2.ButtonStyle.SECONDARY,
      size: 'SMALL',
      themeIcon: 'trash',
      isAvailable: function(data$value$childLock) {
        return ! data$value$childLock;
      },
      confirmationView: function(X, data) {
        return data.ConfirmationModal.create({
          primaryAction: this.clone().copyFrom({ label: 'Yes, Confirm' }),
          data: data,
          modalStyle: 'DESTRUCTIVE',
          title: 'Clear Document',
          maxWidth: '35vw',
          closeable: false
        }).add('This will remove all content from the document.')
      },
      code: function() {
        this.data.eval_('clear');
      }
    },
    {
      name: 'benchmark',
      label: 'Benchmark flow',
      buttonStyle: foam.u2.ButtonStyle.SECONDARY,
      size: 'SMALL',
      themeIcon: 'speed',
      // Show only when the loadPerf command it invokes is runnable (same permission).
      availablePermissions: [ 'command.read.loadPerf' ],
      isEnabled: function(data$value$name) { return !! data$value$name; },
      code: async function() {
        // loadPerf reloads the SAVED flow under capture, so unsaved edits would be lost.
        if ( this.data.value.revision ) {
          this.notify('Save the flow first - Benchmark reloads the saved version.', '', this.LogLevel.ERROR, true);
          return;
        }
        await this.data.benchmarkFlow_();
      }
    },
    {
      name: 'exportToPDF',
      label: 'Export to PDF',
      buttonStyle: foam.u2.ButtonStyle.SECONDARY,
      size: 'SMALL',
      themeIcon: 'download',
      code: async function() {
        try {
          await this.data.exportToPDF_();
        } catch ( e ) {
          this.notify(e.message, '', this.LogLevel.ERROR, true);
        }
      }
    },
    {
      name: 'reset',
      label: 'Start a New Flow',
      buttonStyle: foam.u2.ButtonStyle.TERTIARY,
      size: 'SMALL',
      themeIcon: 'plus',
      isAvailable: function(showPrompts) {
        return showPrompts;
      },
      confirmationView: function(X, data) {
        return data.ConfirmationModal.create({
          primaryAction: this.clone().copyFrom({ label: 'Yes, Confirm' }),
          data: data,
          modalStyle: 'DESTRUCTIVE',
          title: 'Start a New Flow',
          maxWidth: '35vw',
          closeable: false
        }).add('Unsaved changes will be lost. Are you sure you want to start a new Flow?');
      },
      code: function() {
        this.data.eval_('clear');
        var flow = this.data.value;
        flow.name     = '';
        this.mementoMgr.clear();
        flow.version  = undefined;
        flow.revision = undefined;
        flow.childLock = false;
      }
    },
    {
      name: 'undo',
      label: '',
      help: 'Undo',
      buttonStyle: 'BLACK',
      themeIcon: 'redo',
      isEnabled: function(data$mementoMgr$stackSize_, data$isLoading_) {
        return !! data$mementoMgr$stackSize_ && ! data$isLoading_;
      },
      code: function() {
        this.data.mementoMgr.back();
      }
    },
    {
      name: 'redo',
      label: '',
      help: 'Redo',
      buttonStyle: 'BLACK',
      themeIcon: 'undo',
      isEnabled: function(data$mementoMgr$redoSize_, data$isLoading_) {
        return !! data$mementoMgr$redoSize_ && ! data$isLoading_;
      },
      code: function() {
        this.data.mementoMgr.forth();
      }
    },
    {
      name: 'fullScreen',
      toolTip: 'Toggle Presentation Mode / ESC',
      label: '',
      buttonStyle: foam.u2.ButtonStyle.SECONDARY,
      isAvailable: function(data$flowMode) {
        return data$flowMode.showsFullscreenButton;
      },
      code: function() {
        var target = this.data.flowMode.getToggleTarget();
        if ( target ) {
          this.data.flowMode = target;
        }
      }
    },
    {
      name: 'graphMode',
      toolTip: 'Toggle Graph View',
      label: '',
      themeIcon: 'flow',
      buttonStyle: foam.u2.ButtonStyle.SECONDARY,
      availablePermissions: [ 'reflow.graph' ],
      isAvailable: function(showPrompts) {
        return !! showPrompts;
      },
      code: function() {
        this.data.graphMode = ! this.data.graphMode;
      }
    }
  ]
});


foam.CLASS({
  package: 'foam.core.reflow',
  name: 'LimitEditHeader',
  extends: 'foam.u2.View',

  requires: [
    'foam.core.reflow.FlowMode'
  ],

  css: `
    <<container {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
    }
    <<title {
      font-weight: $font-medium;
      color: $textDefault;
    }
  `,

  methods: [
    function render() {
      var self = this;
      this.
        addClass().
        add(this.slot(function(flow, permission) {
          var e = self.E().start().addClass(self.myClass('container'));

          if ( permission ) {
            var action = self.EDIT_LIMITED.clone();
            action.availablePermissions = [ permission ];
            action.availablePermissionsSlot_ = null; // reset permission cache

            e.startContext({ data: self })
              .tag(action)
            .endContext();
          }

          return e.end();
        }, this.data.value$, this.data.value$.dot('limitedEditPermission')))
        ;
    }
  ],

  actions: [
    {
      name: 'editLimited',
      label: 'Edit',
      buttonStyle: foam.u2.ButtonStyle.PRIMARY,
      size: 'SMALL',
      code: function() {
        this.data.flowMode = this.FlowMode.LIMIT_EDIT_CONSOLE;
      }
    }
  ]
});


foam.CLASS({
  package: 'foam.core.reflow',
  name: 'Layout',
  extends: 'foam.u2.Element',

  imports: [
    'window'
  ],

  css: `
    << {
      display: grid;
      grid-template-rows: max-content minmax(0, 1fr);
      height: 100%;
      min-height: -webkit-fill-available;
    }
    <<flex-container {
      display: flex;
      flex-direction: row;
      overflow: auto;
      grid-row: 2;
      height: auto;
      min-height: 0;
    }
    <<header {
      padding: 5px 24px;
      height: fit-content;
      max-height: 64px;
      background-color: $backgroundDefault;
      border-bottom: 1px solid $borderLight;
    }
    <<l {
      padding: 4px;
      background-color: $backgroundDefault;
      width: 15%;
      border-right: 1px solid $borderLight;
      flex: 0 0 auto;
      overflow-y: auto;
    }
    <<:not(<<presentation_only, <<limit_edit, <<presentation) <<middle-holder {
      padding: 16px 16px 0 16px;
    }
    <<middle-holder {
      padding: 0;
      width: 100%;
      background-color: $backgroundTertiary;
      overflow: auto;
      flex: 3 1 50%;
    }
    <<:not(<<presentation_only, <<limit_edit, <<presentation) <<m {
      border: 2px dashed $borderLight;
    }
    <<m {
      overflow-x: auto;
      background-color: $backgroundDefault;
    }
    <<r {
      overflow-y: auto;
      width: 40%;
      background-color: $backgroundDefault;
      flex: 0 0 auto;
    }
    <<r .foam-u2-ActionView { min-width: 40px; }
    <<:not(<<presentation_only, <<limit_edit, <<presentation) <<resize-handle {
      flex: 0 0 4px;
      cursor: ew-resize;
      background: $backgroundSecondary;
      height: 100%;
      z-index: 10;
    }
    <<resize-handle:hover, <<resize-handle:active {
      background: $backgroundBrandSecondary;
    }

    <<r .foam-core-reflow-SinkView, <<r .foam-u2-view-IntView {
      width: 100%;
    }

    << .foam-u2-RangeView-skip {
      width: 100%;
    }

    <<menuClosed {
     width: 60px!important;
     transition: width 0.2s cubic-bezier(0.4,0,0.2,1);
    }

    <<r .foam-u2-PropertyBorder-select {
      padding: 5px;
      background-color: $backgroundTertiary;
      border-radius: 4px;
      gap: 10px;
    }
    <<r .foam-u2-PropertyBorder-view {
      width: 100%;
    }
    <<r .foam-core-reflow-PropertyListView {
      justify-content: space-between;
    }
    @media (min-width: /*%DISPLAYWIDTH.XL%*/ 1280px ) {
      <<:not(<<presentation_only, <<limit_edit, <<presentation) <<middle-holder {
        padding: 24px 24px 0 24px;
      }
    }
  `,

  constants: [
    {
      type: 'Int',
      name: 'MIN_SIDEBAR_WIDTH_FALLBACK',
      value: 280
    }
  ],

  properties: [
    'showLeft',
    'showRight',
    'showHeader',
    'isMenuOpen',
    'left',
    'middle',
    'right',
    'header',
    {
      class: 'Int',
      name: 'rightWidth',
      factory: function() {
        var saved = this.window.localStorage['foam.reflow.layout.rightWidth'];
        return saved ? parseInt(saved) : 550;
      },
      postSet: function(_, n) {
        this.window.localStorage['foam.reflow.layout.rightWidth'] = n;
      }
    },
    {
      class: 'Int',
      name: 'leftWidth',
      factory: function() {
        var saved = this.window.localStorage['foam.reflow.layout.leftWidth'];
        return saved ? parseInt(saved) : 300;
      },
      postSet: function(_, n) {
        this.window.localStorage['foam.reflow.layout.leftWidth'] = n;
      }
    },
    'oldX_', 'oldWidth_'
  ],

  methods: [
    function render() {
      var self = this;
      this.
        addClass().
        start('div', {}, this.header$).addClass(this.myClass('header')).show(this.showHeader$).end().
        start().addClass(this.myClass('flex-container')).
          start('div', {}, this.left$).
            addClass(this.myClass('l')).
            enableClass(this.myClass('menuClosed'), this.isMenuOpen$.map(open => !open)).
            show(this.showLeft$).
            style({ width: this.leftWidth$.map(w => w + 'px') }).
          end().
          start('div').
            addClass(this.myClass('resize-handle')).
            attrs({ draggable: 'true', 'data-side': 'left' }).
            on('dragstart', self.dragStart.bind(self)).
            on('drag', self.drag.bind(self)).
            on('dragend', self.dragEnd.bind(self)).
          end().
          start().addClass(this.myClass('middle-holder')).
            start('div', {}, this.middle$).addClass(this.myClass('m')).end().
          end().
          // --- Resize handle ---
          start('div').
            addClass(this.myClass('resize-handle')).
            attrs({ draggable: 'true', 'data-side': 'right' }).
            on('dragstart', self.dragStart.bind(self)).
            on('drag', self.drag.bind(self)).
            on('dragend', self.dragEnd.bind(self)).
          end().
          // --- Right sidebar ---
          start('div', {}, this.right$).
            addClass(this.myClass('r')).
            style({ width: this.rightWidth$.map(w => w + 'px') }).
            show(this.showRight$).
          end().
        end();
    },
  ],

  listeners: [
     {
      name: 'dragStart',
      code: function(evt) {
        evt.dataTransfer.effectAllowed = 'none';
        evt.dataTransfer.dropEffect = 'none';
        let dragImg_ = document.createElement('img');
        dragImg_.src = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
        evt.dataTransfer.setDragImage(dragImg_, 0, 0);
        var sidebarName = evt.target.dataset.side + 'Width';
        this.oldX_ = evt.clientX;
        this.oldWidth_ = this[sidebarName] || this.MIN_SIDEBAR_WIDTH_FALLBACK;
      }
    },
    {
      name: 'drag',
      code: function(evt) {
        evt.preventDefault();
        var sidebarName = evt.target.dataset.side + 'Width';
        if ( ! sidebarName || event.clientX == 0 ) return;
        var w = evt.clientX - this.oldX_;
        if ( sidebarName == 'leftWidth' ) {
          w = this.oldWidth_ + w;
        } else {
          w = this.oldWidth_ - w;
        }
        if ( w > this.MIN_SIDEBAR_WIDTH_FALLBACK ) {
          this[sidebarName] = w;
        }
      }
    },
    {
      name: 'dragEnd',
      code: function(evt) {
        this.drag(evt);
      }
    }
  ]
});


foam.ENUM({
  package: 'foam.core.reflow',
  name: 'FlowMode',

  documentation: 'Defines the display and interaction mode for Flow/Console views.',

  properties: [
    {
      class: 'Boolean',
      name: 'showsPrompts',
      documentation: 'Whether to show UI prompts and editing UI'
    },
    {
      class: 'Boolean',
      name: 'showTree',
      documentation: 'Whether to show Block Tree'
    },
    {
      class: 'Boolean',
      name: 'showDetail',
      documentation: "Whether to show the current Block's DetailView"
    },
    {
      class: 'Boolean',
      name: 'showsHeader',
      documentation: 'Whether to show the header bar'
    },
    {
      class: 'Boolean',
      name: 'autoscrollEnabled',
      documentation: 'Whether to auto-scroll to bottom after command execution'
    },
    {
      class: 'Boolean',
      name: 'autosaveEnabled',
      documentation: 'Whether to auto-save script changes to localStorage'
    },
    {
      class: 'Boolean',
      name: 'allowsEscapeToggle',
      documentation: 'Whether ESC key can toggle presentation mode'
    },
    {
      class: 'Boolean',
      name: 'showsFullscreenButton',
      documentation: 'Whether to show the fullscreen/minimize toggle button'
    },
    {
      class: 'String',
      name: 'fullscreenIcon',
      documentation: 'Icon name for fullscreen button (fullScreen or minimize)'
    },
    {
      class: 'Boolean',
      name: 'isLimitedEditMode',
      documentation: 'Whether this is a limited edit mode variant'
    },
    {
      class: 'Boolean',
      name: 'checksAutosave',
      documentation: 'Whether to check for and prompt about autosaved scripts'
    },
    {
      class: 'Boolean',
      name: 'showsHelpKey',
      documentation: 'Whether F1 help key is available'
    },
    {
      class: 'Boolean',
      name: 'forceNavHide',
      documentation: 'Whether to force hiding the app navigation bars',
    },
    {
      name: 'getToggleTarget',
      documentation: 'Returns the FlowMode to switch to when toggling, null if toggle not allowed',
      value: function() { return null; }
    }
  ],

  values: [
    {
      name: 'CONSOLE',
      label: 'Console',
      showsPrompts: true,
      showTree: true,
      showDetail: true,
      showsHeader: true,
      autoscrollEnabled: true,
      autosaveEnabled: true,
      allowsEscapeToggle: true,
      showsFullscreenButton: true,
      fullscreenIcon: 'fullScreen',
      isLimitedEditMode: false,
      checksAutosave: true,
      showsHelpKey: true,
      getToggleTarget: function() { return foam.core.reflow.FlowMode.PRESENTATION; }
    },
    {
      name: 'CHAT',
      label: 'CHAT',
      showsPrompts: true,
      showTree: false,
      showDetail: false,
      showsHeader: true,
      autoscrollEnabled: true,
      autosaveEnabled: true,
      allowsEscapeToggle: true,
      showsFullscreenButton: true,
      fullscreenIcon: 'fullScreen',
      isLimitedEditMode: false,
      checksAutosave: true,
      showsHelpKey: true,
      getToggleTarget: function() { return foam.core.reflow.FlowMode.CONSOLE; }
    },
    {
      name: 'PRESENTATION',
      label: 'Presentation',
      showsPrompts: false,
      showTree: false,
      showDetail: false,
      showsHeader: true,
      autoscrollEnabled: false,
      autosaveEnabled: true,
      allowsEscapeToggle: true,
      showsFullscreenButton: true,
      fullscreenIcon: 'minimize',
      isLimitedEditMode: false,
      checksAutosave: true,
      showsHelpKey: false,
      forceNavHide: true,
      getToggleTarget: function() { return foam.core.reflow.FlowMode.CHAT; }
    },
    {
      name: 'PRESENTATION_ONLY',
      label: 'Presentation Only',
      showsPrompts: false,
      showTree: false,
      showDetail: false,
      showsHeader: false,
      autoscrollEnabled: false,
      autosaveEnabled: false,
      allowsEscapeToggle: false,
      showsFullscreenButton: false,
      fullscreenIcon: 'minimize',
      isLimitedEditMode: false,
      checksAutosave: false,
      showsHelpKey: false,
      getToggleTarget: function() { return null; }
    },
    {
      name: 'LIMIT_EDIT',
      label: 'Limited Edit',
      showsPrompts: false,
      showTree: false,
      showDetail: false,
      showsHeader: true,
      autoscrollEnabled: false,
      autosaveEnabled: false,
      allowsEscapeToggle: false,
      showsFullscreenButton: false,
      fullscreenIcon: 'minimize',
      isLimitedEditMode: true,
      checksAutosave: true,
      showsHelpKey: false,
      getToggleTarget: function() { return foam.core.reflow.FlowMode.LIMIT_EDIT_CONSOLE; }
    },
    {
      name: 'LIMIT_EDIT_CONSOLE',
      label: 'Limited Edit Console',
      showsPrompts: true,
      showTree: true,
      showDetail: true,
      showsHeader: true,
      autoscrollEnabled: true,
      autosaveEnabled: true,
      allowsEscapeToggle: true,
      showsFullscreenButton: true,
      fullscreenIcon: 'fullScreen',
      isLimitedEditMode: true,
      checksAutosave: true,
      showsHelpKey: false,
      forceNavHide: true,
      getToggleTarget: function() { return foam.core.reflow.FlowMode.LIMIT_EDIT; }
    },
    {
      // a page built on a flow, such as an agent's chat: the prompt line without the editor
      name: 'CHAT_ONLY',
      label: 'Chat Only',
      showsPrompts: true,
      showTree: false,
      showDetail: false,
      showsHeader: false,
      autoscrollEnabled: true,
      autosaveEnabled: false,
      allowsEscapeToggle: false,
      showsFullscreenButton: false,
      fullscreenIcon: 'minimize',
      isLimitedEditMode: false,
      checksAutosave: false,
      showsHelpKey: false,
      getToggleTarget: function() { return null; }
    }
  ]
});


// Create an Abstract base class for Consovle because so
// we can override the 'route' property in the concrete
// sub-class. You can't override a mixin property because
// both properties are technically in the same class.
foam.CLASS({
  package: 'foam.core.reflow',
  name: 'AbstractConsole',
  extends: 'foam.u2.Controller',
  implements: [ 'foam.core.reflow.Flowable' ],
  mixins: [ { path: 'foam.u2.Router', priority: 200 } ],
  abstract: true
});


foam.CLASS({
  package: 'foam.core.reflow',
  name: 'Console',
  extends: 'foam.core.reflow.AbstractConsole',

  documentation: `
    If you want to embed FLOWs in regular U3 views without all of the editing UI, you can do it like this:
    requires: [ 'foam.core.reflow.Console' ]
    ...
    this.add(self.Console.create({route: 'name of flow to load', flowMode: foam.core.reflow.FlowMode.PRESENTATION_ONLY});
  `,

  implements: [ 'foam.core.reflow.TreeCellFormatter' ],

  requires: [
    'foam.ai.llm.ConversationalLLMService',
    'foam.ai.llm.NullLLMService',
    'foam.core.reflow.BadBlock',
    'foam.core.reflow.Block',
    'foam.core.reflow.DependencyScanner',
    'foam.core.reflow.Flow',
    'foam.core.reflow.FlowMode',
    'foam.core.reflow.Flowable',
    'foam.core.reflow.FlowableTree',
    'foam.core.reflow.Layout',
    'foam.core.reflow.LimitEditHeader',
    'foam.core.reflow.ReactiveSectionedDetailView',
    'foam.core.reflow.ReflowConfigView',
    'foam.core.reflow.ReflowHeader',
    'foam.core.reflow.ReflowToolBar',
    'foam.core.reflow.ToolbarControl',
    'foam.core.reflow.graph.FlowGraphView',
    'foam.dao.ArrayDAO',
    'foam.log.LogLevel',
    'foam.u2.Link',
    'foam.u2.dialog.ConfirmationModal'
  ],

  imports: [
    'auth?',
    'commandDAO',
    'flowDAO',
    'isMenuOpen',
    'llmService? as parentLLMService',
    'notify',
    'params',
    'setTimeout',
    'showNav',
    'toolbarControlDAO',
    'window'
  ],

  constants: [
    {
      type: 'String',
      name: 'AUTOSAVED_SCRIPT_PREFIX',
      value: 'foam.reflow.autosavedscript'
    }
  ],

  exports: [
    'addToScope',
    'clearFlow',
    'commands_',
    'copyChild',
    'createFlowChildName',
    'currentBlock',
    'eval_',
    'findFlowChildByName',
    'flowChildren',
    'graphFocus',
    'graphMode',
    'history_',
    'includeFlow',
    'llmService',
    'localScope',
    'log',
    'mementoMgr',
    'moveFlowChild',
    'moveFlowChildAfter',
    'out',
    'pasteBlocks',
    'perfCapture_',
    'promptMode',
    'refreshFlowScope',
    'save',
    'scope',
    'scrollToBottom',
    'selected',
    'selectFromTree',
    'serializeBlocks',
    'softSelected',
    'showPrompts',
    'titlePrefix',
    'titleSuffix',
    'isChildLocked',
    'value as flow'
  ],

  css: `
    << {
      display: flex;
      flex-direction: column;
      width: 100%;
      height: -webkit-fill-available;
      position: relative;
      align-items: center;
      justify-content: center;
    }
    <<output {
      flex: 1;
      overflow: auto;
      text-align: left;
      width: 100%;
      position: relative;
      overflow-anchor: none;
    }
    <<loading-indicator {
      position: absolute;
      top: 200px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 16px;
      padding: 32px;
      background: $backgroundDefault;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
      z-index: $z-modal;
      width: 400px;
      max-width: 90%;
      justify-content: center;
    }
    <<loading-header {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    <<loading-indicator .foam-u2-ProgressView {
      width: 100%;
    }
    <<loading-text {
      color: $textDefault;
      font-size: 16px;
      font-weight: $font-medium;
      text-align: center;
    }
    <<loading-progress {
      color: $textSecondary;
      font-size: 14px;
      text-align: center;
    }
    .foam-core-reflow-FlowableTree-element-row.locked .foam-u2-ActionView-close {
      color: $orange500 !important;
    }
    <<graph {
      flex: 1;
      width: 100%;
      min-height: 0;
    }
    <<previewing {
      flex: 0 0 40%;
      min-height: 0;
      overflow: auto;
      border-top: 1px solid $borderLight;
    }
    <<previewing .block:not(.preview-path) { display: none; }
    <<previewing .block.preview-path { display: block !important; }
    <<element-row-icon , <<element-row-icon svg {
      color: $textBrand;
      fill: currentColor;
      width: 24px;
      height: 24px;
    }
  `,

  properties: [
    {
      name: 'llmService',
      factory: function() {
        // TODO: It would be better if there was also a transient ConversationalLLMService on the server
        // that could be used when combined with a UUID so that the whole conversation isn't sent with each
        // request. If the session id isn't found then an exeception would be thrown and then the whole
        // conversation would be sent on the next request.
        return this.parentLLMService ?
          this.ConversationalLLMService.create({delegate: this.parentLLMService}) :
          this.NullLLMService.create() ;
      }
    },
    {
      name: 'childType',
      factory: function() {
        return this.Block;
      }
    },
    {
      name: 'scope',
      getter: function() {
        return {...this.localScope, ...this.flowScope};
      }
    },
    {
      class: 'Enum',
      of: 'foam.core.reflow.FlowMode',
      name: 'flowMode',
      value: 'CONSOLE',
      memorable: true
    },
    {
      class: 'Boolean',
      name: 'graphMode',
      documentation: 'Show the flow as a dependency graph instead of the document.',
      memorable: true
    },
    {
      class: 'String',
      name: 'graphFocus',
      documentation: 'flowName the graph is focused on (only its dependency chain is shown); empty for the whole flow.',
      transient: true,
      hidden: true
    },
    {
      class: 'Boolean',
      name: 'graphPreview',
      documentation: 'In graph mode, show the selected block\'s rendered output in a drawer under the canvas.',
      value: true
    },
    {
      class: 'String',
      name: 'route',
      memorable: true,
      postSet: async function(o, n) {
        if ( ! this.out ) return;
        if ( n !== this.value.name ) {
          this.clearFlow();
          if ( n ) {
            // Check for autosaved script before loading
            var autosaveLoaded = await this.checkForAutosavedScript(n);
            // Only load from database if autosave wasn't loaded
            if ( ! autosaveLoaded ) {
              await this.eval_(`load("${n}")`);
            }
            this.value.name = n;
            this.selected = this.currentBlock;
          }
        }
      }
    },
    {
      class: 'String',
      name: 'flowName',
      value: 'flow',
      getter: function() { return 'flow'; }
    },
    {
      class: 'String',
      name: 'input',
      view: {
        class: 'foam.u2.TextField', // Avoids ModeAltView focus() issue
        autocomplete: 'off',
        onKey: false
      }
    },
    'input_', // Element pointer
    {
      name: 'out'
    },
    {
      name: 'showPrompts',
      value: true,
      expression: function(flowMode) {
        return flowMode.showsPrompts;
      },
      preSet: function(_, n) { return n === 'false' ? '' : n; },
//      memorable: true // use flowMode
    },
    {
      class: 'Boolean',
      name: 'graphAllowed_',
      documentation: 'reflow.graph permission check result; gates the graph even when graphMode arrives from the URL.',
      transient: true,
      hidden: true
    },
    {
      class: 'Boolean',
      name: 'graphVisible_',
      documentation: 'The graph only replaces the document while editing; presentation modes always show the document.',
      transient: true,
      hidden: true,
      expression: function(showPrompts, graphMode, graphAllowed_) {
        return !! showPrompts && graphMode && graphAllowed_;
      }
    },
    {
      name: 'commands_',
      documentation: 'Every Command from commandDAO keyed by id, filled once on load. The graph asks it for a block\'s category.',
      hidden: true,
      transient: true,
      factory: function() { return {}; }
    },
    {
      name: 'showTree',
      value: true,
      expression: function(flowMode) {
        return flowMode.showTree;
      }
    },
    {
      name: 'showDetail',
      value: true,
      expression: function(flowMode) {
        return flowMode.showDetail;
      }
    },
    {
      class: 'StringArray',
      name: 'history_',
      factory: function() {
        try {
          return JSON.parse(this.window.localStorage[this.historyKey()]);
        } catch (x) {
        }
        return [];
      }
    },
    {
      class: 'String',
      name: 'promptMode',
      documentation: `A ToolbarControl toolbar a command pins for this flow. Set, the
        prompt line shows that toolbar without the mode picker, and the user's own choice
        is kept for other flows. Cleared with the flow.`
    },
    {
      class: 'Int',
      name: 'historyLength',
      value: 50
    },
    {
      class: 'Int',
      name: 'historyPosition',
      value: 0
    },
    {
      name: 'localScope',
      // TODO: contains commands, so maybe commandScope would be a better name
      factory: function() {
        return {
          this:   this,
          output: this.out // TODO: used?
        };
      }
    },
    {
      name: 'flowScope',
      factory: function() { return {}; }
    },
    'currentBlock',
    {
      class: 'Boolean',
      name: 'isLoading_',
      hidden: true,
      transient: true
    },
    {
      class: 'Boolean',
      name: 'isLoadingMinimized_',
      hidden: true,
      transient: true,
      value: false
    },
    {
      class: 'Int',
      name: 'loadingProgress_',
      hidden: true,
      transient: true,
      value: 0
    },
    {
      class: 'Int',
      name: 'totalBlocks_',
      hidden: true,
      transient: true,
      value: 0
    },
    {
      name: 'perfCapture_',
      hidden: true,
      transient: true,
      documentation: `Per-block cost rows for the load in progress: the loadPerf command
        points this at the capturing Perf's buffer, and onScriptChange drops it when the
        load ends. Held per Console rather than on window so a perf block detaching
        mid-load (clearFlow) cannot reach another capture's buffer.`
    },
    {
      class: 'Int',
      name: 'loadingPercentage_',
      hidden: true,
      transient: true,
      value: 0,
      documentation: 'Progress percentage (0-100) for the loading indicator'
    },
    {
      name: 'selected',
      factory: function() { return this; }
    },
    'softSelected',
    {
      name: 'titlePrefix',
      documentation: `
        An empty view in the header, just left of the flow's name, for the
        flow's own content to fill: a document can show where it sits there,
        as in "Guides · 2 of 3 ›". The Console adds nothing to it. The header
        sets it each time it is drawn, after switching to presentation mode
        for example, so a view that fills it follows this property.
      `
    },
    {
      name: 'titleSuffix',
      documentation: `
        An empty view in the header, just after the flow's version, for the
        flow's own content to fill. Set like titlePrefix.
      `
    },
    {
      name: 'value',
      // The Console's Flow Value, which is the Flow object it is saved as
      factory: function() { return this.Flow.create(); }
    },
    {
      class: 'FObjectProperty',
      name: 'mementoMgr',
      factory: function() {
        return foam.memento.MementoMgr.create({memento$: this.value.script$, position$: this.value.revision$});
      }
    },
    {
      name: 'viewTitle',
      expression: function(value$label) {
        return value$label || 'Flow';
      }
    },
    'flowErrors_',
    {
      name: 'flowGraph_',
      documentation: 'DependencyScanner output for the loaded flow; refreshed by generateScriptString().',
      transient: true,
      hidden: true
    },
    {
      class: 'Boolean',
      name: 'renaming_',
      transient: true,
      hidden: true,
      documentation: 'Set while this Console is putting a name back, so the write does not re-enter onBlockRenamed.'
    },
    {
      class: 'Boolean',
      name: 'isChildLocked',
      hidden: true,
      transient: true,
      documentation: 'Mirrors value.childLock so it can be exported on its own.',
      expression: function(value$childLock) {
        return !! value$childLock;
      }
    }
  ],

  methods: [
    function init() {
      this.__subContext__.register(foam.core.reflow.ClassLink, 'foam.doc.ClassLink');

      this.SUPER();
      this.addCrumb();
    },
    function getAutosaveKey(scriptName) {
      // Include script name in the key to prevent tabs from overwriting each other
      // Handle unnamed scripts with a separate key
      scriptName = scriptName || this.value.name || '_unnamed';
      return this.AUTOSAVED_SCRIPT_PREFIX + ':' + scriptName;
    },

    function clearAutosave(scriptName) {
      this.window.localStorage.removeItem(this.getAutosaveKey(scriptName));
    },

    function loadAutosaveData(scriptName) {
      var key = this.getAutosaveKey(scriptName);
      var dataStr = this.window.localStorage[key];
      if ( ! dataStr ) return null;

      try {
        return JSON.parse(dataStr);
      } catch (e) {
        this.clearAutosave(scriptName);
        return null;
      }
    },

    async function copyChild(childName) {
      // Make a copy of a flow child
      var c = this.findFlowChildByName(childName);
      if ( c ) {
        await this.eval_(c.cmd);
        this.currentBlock.value.copyFrom(c.value);
      }
    },

    async function pasteBlocks(text, opt_parent) {
      /** Add blocks from their serialized form (see serializeBlocks()). Names that
          collide with blocks already in the flow are renamed, and references among
          the pasted blocks follow the rename so the group stays wired. Returns the
          names of the pasted top-level blocks. */
      var blocks;
      try { blocks = JSON.parse(text); } catch (e) {}
      if ( ! Array.isArray(blocks) || ! blocks.length ||
           ! blocks.every(b => b && foam.String.isInstance(b.flowName) && foam.String.isInstance(b.cmd)) ) {
        throw new Error('Clipboard does not contain flow blocks');
      }

      var scanner = this.DependencyScanner.create({ ignore: Object.keys(this.localScope) });
      var names   = scanner.names(blocks);
      var used    = new Set(names);
      var isTaken = n => used.has(n) || !! this.findFlowChildByName(n);
      var renames = {};

      names.forEach(n => {
        if ( ! this.findFlowChildByName(n) ) return;
        renames[n] = scanner.freeName(n, isTaken);
        used.add(renames[n]);
      });
      scanner.rewrite(blocks, renames);

      await this.includeScript(JSON.stringify(blocks), opt_parent);

      return blocks.map(b => b.flowName);
    },

    async function includeFlow(name, parent) {
      if ( ! name ) return;
      var flow = await this.flowDAO.find(name);

      if ( flow ) {
        // Including under a parent block, such as an 'include' command, runs
        // eval_ for each child, which moves currentBlock to the last child.
        // When the parent itself is being loaded, includeScript then applies
        // the parent's saved args and onLoad to currentBlock, so put it back.
        var currentBlock = this.currentBlock;
        await this.includeScript(flow.script, parent);
        if ( parent ) this.currentBlock = currentBlock;
      }
    },

    async function benchmarkFlow_() {
      /** Purge the loaded flow's DAO caches, then reload it under performance capture.
          Without the purge, benchmarking an already-open flow measures the WARM cache
          (few server calls) instead of the real cold-load cost. **/
      var daos = [], seen = {};
      function walk(b) {
        if ( ! b ) return;
        var d = b.value && b.value.dao;
        if ( d && d.cmd && ! seen[d.$UID] ) { seen[d.$UID] = true; daos.push(d); }
        ( b.flowChildren || [] ).forEach(walk);
      }
      ( this.flowChildren || [] ).forEach(walk);
      for ( var i = 0 ; i < daos.length ; i++ ) {
        try { await daos[i].cmd(foam.dao.DAO.PURGE_CMD); } catch (e) { /* not a caching dao */ }
      }
      await this.eval_('loadPerf("' + this.value.name + '")');
    },

    async function exportToPDF_() {
      /** Render each top-level Block onto its own landscape page.
          html2pdf is loaded from the CDN on demand; its URL is already whitelisted
          in src/cspdirectives.jrl under the 'foam-url' script-src key. **/
      await foam.u2.JsLib.create({
        src: 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.9.3/html2pdf.bundle.min.js'
      }).installLib();

      // installLib() resolves even when the script fails to load, so check the global.
      var html2pdf = this.window.html2pdf;
      if ( ! html2pdf ) throw new Error('The PDF library could not be loaded.');

      var out    = this.out?.element_;
      var blocks = out ? out.querySelectorAll(':scope > .block') : [];
      if ( ! blocks.length ) throw new Error('There is nothing to export.');

      var worker = html2pdf().set({
        margin:      0.5,
        filename:    ( this.value.name || 'flow' ) + '.pdf',
        image:       { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF:       { unit: 'in', format: 'a4', orientation: 'landscape' }
      }).from(blocks[0]).toContainer().toCanvas().toImg().toPdf();

      for ( var i = 1 ; i < blocks.length ; i++ ) {
        worker = worker.
          get('pdf').
          then(function(pdf) { pdf.addPage('a4', 'landscape'); }).
          from(blocks[i]).toContainer().toCanvas().toImg().toPdf();
      }

      await worker.save();
    },

    async function includeScript(script, parent, skipParse, perfParent, progress) {
      var ctx = parent?.__subContext__ || this.__subContext__;
      if ( ! script ) return;
      var cs = skipParse ?
        script :
        foam.json.parseString(script, ctx);

      // The loading indicator shows the Console's counters, sized when a load
      // starts. An 'include' block adds its flow's blocks under itself while
      // that load is running; if they counted there, a flow of 10 blocks with
      // one 'include' of 5 blocks would show "Loading block 15 of 10". So a
      // call with a parent but no tracker, such as includeFlow(name, parent),
      // counts into its own tracker and the include counts as one block.
      // Recursion into flowChildren passes its tracker down.
      if ( ! progress ) {
        progress = parent ? {} : this;
        progress.totalBlocks_     = this.countBlocks(cs);
        progress.loadingProgress_ = 0;
      }

      for ( var i = 0 ; i < cs.length ; i++ ) {
        var c = cs[i];

        // Update progress counter for all blocks (including nested)
        progress.loadingProgress_++;
        progress.loadingPercentage_ = Math.round((progress.loadingProgress_ / progress.totalBlocks_) * 100);

        // Per-block attribution for the reflow Perf block: when a capture pointed
        // perfCapture_ at its buffer, record this block's cost. A nested call writes
        // into the row of the block it ran inside, so the report keeps the block tree.
        // No-op (single array check) when not capturing.
        var perfSink_ = perfParent ? perfParent.children :
          ( Array.isArray(this.perfCapture_) ? this.perfCapture_ : null );
        var perfRow_ = null, perfT_, perfDom_, perfHeap_;
        if ( perfSink_ ) {
          perfT_    = this.window.performance.now();
          perfDom_  = this.window.document.querySelectorAll('*').length;
          perfHeap_ = ( this.window.performance.memory && this.window.performance.memory.usedJSHeapSize ) || 0;
          // Pushed before the block runs so children have a row to attach to; the
          // costs land on it once the block and its children are done.
          // flowName from the script (reliable) since currentBlock may become a child.
          perfRow_ = { flowName: c.flowName || c.cmd, cmd: c.cmd, start: perfT_, children: [] };
          perfSink_.push(perfRow_);
        }

        await ctx.eval_(c.cmd, undefined, undefined, parent);

        // This occurs if eval_() has an error and creates a BadBlock
        if ( this.BadBlock.isInstance(this.currentBlock.value) ) {
          this.currentBlock.value.block = this.currentBlock;
          this.currentBlock.value.cmd = c.cmd;
          try {
            let json = JSON.parse(script);
            this.currentBlock.value.script = JSON.stringify(json[i], null, '\t');
          } catch (x) {
          }
        }

        let args = { ...c };
        if ( args.value )
          delete args.value;
        // Don't copy flowChildren as they'll be processed separately
        if ( args.flowChildren )
          delete args.flowChildren;
        this.currentBlock.copyFrom(args);

        if ( this.currentBlock.value && c.value ) {
          // if ( c.value.clone ) c.value = c.value.clone(ctx);
          this.currentBlock.value.copyFrom(c.value);
        }

        // Wrap onLoad in try-catch to prevent errors in one block from stopping other blocks
        try {
          await this.currentBlock.value?.onLoad?.();
        } catch (error) {
          console.error('Error loading block:', this.currentBlock.flowName, error);
          this.currentBlock.value = this.BadBlock.create({block: this.currentBlock, /*cmd: c.cmd,*/ script: c, error: error.toString()});
          // Continue processing other blocks even if this one failed
        }

        if ( c.flowChildren ) {
          await this.includeScript(c.flowChildren, this.currentBlock, true, perfRow_, progress);
        }

        // Measure AFTER onLoad + children: that is where a block's real work runs
        // (script autoRun, DAO select, DOM render). eval_ alone only creates the block.
        if ( perfRow_ ) {
          var perfEnd_ = this.window.performance.now();
          perfRow_.end       = perfEnd_;   // absolute timestamps so the Perf block can
          perfRow_.ms        = perfEnd_ - perfT_;   // bucket profiler samples per block
          perfRow_.domDelta  = this.window.document.querySelectorAll('*').length - perfDom_;
          perfRow_.heapDelta = ( ( this.window.performance.memory && this.window.performance.memory.usedJSHeapSize ) || 0 ) - perfHeap_;
        }
      }
    },

    function countBlocks(blocks) {
      if ( ! blocks || ! blocks.length ) return 0;
      var count = blocks.length;
      blocks.forEach(b => {
        if ( b.flowChildren ) {
          count += this.countBlocks(b.flowChildren);
        }
      });
      return count;
    },

    function clearFlow() {
      this.removeAllFlowChildren();

      // Remove stale flowScope bindings so a script replay (undo/redo)
      // can't resolve a DAO name to a removed block's value.
      this.refreshFlowScope();

      // Select the top-level FLOW object after clearing
      this.selected = this.value;

      // a replay of the flow's commands pins it again
      this.clearProperty('promptMode');
    },

    function historyKey() {
      return this.cls_.id + '_HISTORY';
    },

    async function render() {
      let oldIsMenuOpen = this.isMenuOpen;
      let oldShowNav = this.showNav;
      foam.u2.table.UnstyledTableView.SELECTED_COLUMN_NAMES.memorable = false;
      foam.u2.table.TableView.SELECTED_COLUMN_NAMES.memorable = false;


      this.onDetach(() => {
        this.showNav = true;
        this.isMenuOpen = oldIsMenuOpen;
        // Detach all flow children when closing the flow page
        this.flowChildren.forEach(c => this.detachFlowChild(c));
      });
      this.SUPER();

      var self = this;
      this.value.name$.sub(this.onScriptNameChange);
      this.value.name$.sub(() => this.route = this.value.name);

      // Does this ever happen?
      this.value$.sub(() => this.refreshFlowScope());

      this.flowErrors_$.follow(this.value.errors_$);

      if ( this.auth ) {
        this.auth.check(null, 'reflow.graph').then(ok => this.graphAllowed_ = ok);
      } else {
        this.graphAllowed_ = true;
      }

      globalThis.shell = this; // for debugging

      // Add commands to localScope
      var cmds = (await this.commandDAO.select()).array;

      for ( let i = 0 ; i < cmds.length ; i++ ) {
        if ( cmds[i].aInit ) await cmds[i].aInit();
      }

      cmds.forEach(c => {
        this.commands_[c.id] = c;
        this.localScope[c.id] = async (...args) => {
          var cmd = c.clone(this.currentBlock);
          return await cmd.execute.apply(cmd, args);
        }
      });

      // If this.value.script changes
      //   update this.flowChildren
      //   clearFlow()
      //   rebuild flow
      // If flowChildren changes
      //   update this.value.script

      this.value.script$.sub(this.onScriptChange);
      this.onScriptChange();
      var layout = this.start(this.Layout);

      // Add the Mode as a CSS Class so we can adjust stying based on the mode
      layout.addClass(this.flowMode$.map(m => {
        this.showNav = m.forceNavHide ? false : oldShowNav;
        return layout.myClass(m.toString().toLowerCase());
      }));

      layout.showLeft$   = this.slot(function(showTree, graphVisible_) { return !! showTree && ! graphVisible_; });
      layout.showRight$  = this.showDetail$;
      layout.showHeader$ = this.flowMode$.map(m => m.showsHeader);
      layout.middle.call(this.renderSelf, [this]);

      let setupEditMode = () => {
        this.deepSub(this.onFlowChildrenChange, [this.FLOW_CHILDREN, this.VALUE]);
        layout.left.tag(this.FlowableTree, {data: this, selected$: this.selected$, softSelected$: this.softSelected$, isMenuOpen$: layout.isMenuOpen$});
        layout.right.tag(this.ReflowConfigView, { data$: this.selected$, flowMode$: this.flowMode$});
      };

      if ( this.showPrompts ) {
        setupEditMode();
      } else {
        let sub = this.showPrompts$.sub(() => {
          if ( this.showPrompts ) {
            sub.detach();
            setupEditMode();
          }
        });
      }

      layout.header.add(this.dynamic(function(flowMode, showPrompts) {
        if ( flowMode.isLimitedEditMode && ! flowMode.showsPrompts ) {
          this.tag(self.LimitEditHeader, { data: self });
        } else {
          this.tag(self.ReflowHeader, {data: self, showPrompts: showPrompts, resetFlow: self.clearFlow});
        }
      }, self.flowMode$, self.showPrompts$));

      await this.eval_('preLoad', null, true);

      if ( this.route ) {
        await this.ROUTE.postSet.call(this, '', this.route);
      }
    },

    function renderSelf(self) {
      this.
        addClass(self.myClass()).
        start('div')
          .addClass(self.myClass('graph'))
          .show(self.graphVisible_$)
          .call(function() { self.mountGraph_(this); }).
        end().
        // In graph mode the document doubles as a preview drawer: only the
        // selected block (with its ancestors and children) stays visible.
        start('div', null, self.out$)
          .addClass(self.myClass('output'))
          .enableClass(self.myClass('previewing'), self.graphVisible_$)
          .show(self.slot(function(graphVisible_, graphPreview, selected) {
            return ! graphVisible_ || ( graphPreview && selected !== self && !! selected?.flowName );
          })).
        end().
        // Add loading indicator overlay
        add(self.dynamic(function(isLoading_, isLoadingMinimized_) {
          if ( isLoading_ && ! isLoadingMinimized_ ) {
            this.start()
              .addClass(self.myClass('loading-indicator'))
              .start().addClass(self.myClass('loading-header'))
                .start().addClass(self.myClass('loading-text'))
                  .add('Loading Flow...')
                .end()
                .tag(self.MINIMIZE_LOADING)
              .end()
              .start().addClass(self.myClass('loading-progress'))
                .add(self.loadingProgress_$.map(function(progress) {
                  if ( self.totalBlocks_ > 0 ) {
                    return `Loading block ${progress} of ${self.totalBlocks_}`;
                  }
                  return 'Preparing flow...';
                }))
              .end()
              .tag(foam.u2.ProgressView, { data$: self.loadingPercentage_$ })
            .end();
          }
        }, self.isLoading_$, self.isLoadingMinimized_$)).
        tag(self.ReflowToolBar);

        // These observers might cause scroll issues later when queries in the console can be edited
        // In that case there should be an explicit flag to only do the scroll when the query is submitted
        // from the main console input
      /*
        const resizeObserver = new ResizeObserver(this.scrollToBottom.bind(this));
        var observer = new MutationObserver(function(mutations) {
          for (const record of mutations) {
            for (const addedNode of record.addedNodes) {
              if ( addedNode.nodeType === Node.ELEMENT_NODE )
                resizeObserver.observe(addedNode);
            }
            for (const removedNode of record.removedNodes) {
              if ( removedNode.nodeType === Node.ELEMENT_NODE )
                resizeObserver.unobserve(removedNode);
            }
            if (record.target.childNodes.length === 0) {
              resizeObserver.disconnect();
              observer.disconnect();
            }
          }
        });
        var config = { attributes: true, childList: true, characterData: true };

        observer.observe(this.out.element_, config);
        this.onDetach(() => observer.disconnect());
        this.setTimeout(this.focusInput.bind(this), 500)
        */
    },

    function mountGraph_(pane) {
      // Mounted on first use so flows that never open the graph pay nothing for it.
      var mount = () => pane.tag(this.FlowGraphView, {
        data: this,
        graph$: this.flowGraph_$,
        selected$: this.selected$,
        softSelected$: this.softSelected$,
        flowMode$: this.flowMode$,
        visible$: this.graphVisible_$,
        preview$: this.graphPreview$,
        focusRoot_$: this.graphFocus$
      });

      if ( this.graphVisible_ ) {
        mount();
        return;
      }

      var sub = this.graphVisible_$.sub(() => {
        if ( ! this.graphVisible_ ) return;
        sub.detach();
        mount();
      });
    },

    function log(...args) {
      this.currentBlock.log.apply(this.currentBlock, args);
    },

    function scrollToBottom() {
      this.out.element_.scrollTop = this.out.element_.scrollHeight;
    },

    function addHistory(cmd) {
      if ( cmd.startsWith('history') || cmd.startsWith('help') || cmd === 'save' ) return;

      // avoid adjacent duplicates
      if ( cmd == this.history_[this.history_.length-1] ) return;

      this.history_.push(cmd);

      while ( this.history_.length > this.historyLength ) this.history_.shift();

      this.window.localStorage[this.historyKey()] = foam.json.stringify(this.history_);
    },

    function refreshFlowScope() {
      let s = this.flowScope;

      // Remove old bindings
      for ( var x in s )
        if ( s.hasOwnProperty(x) )
          delete s[x];

      s.flow = this.value;
      let addBindings = (flow) => {
        flow.flowChildren.forEach(c => {
          // Add shortname bindings for DAO children
          if ( c.value && c.flowName.endsWith('DAO') ) {
            s[c.flowName.substring(0, c.flowName.length-3)] = foam.lang.Holder.isInstance(c.value) ? c.value.value : c.value;
          }
          // Add bindings for children
          if ( c.value ) {
            s[c.flowName] = foam.lang.Holder.isInstance(c.value) ? c.value.value : c.value || c.value;
          }
          s[c.flowName + '$block'] = c;
          if ( this.Flowable.isInstance(c) ) addBindings(c);
        });
      };
      addBindings(this);
    },

    async function eval_(cmd, opt_ignoreSelect, ignoreHistory, flowParent) {
      /** opt_ignoreSelect if true, causes the evaled cmd to not become the selected block **/
      var self = this;
      flowParent = flowParent || this;

      cmd = cmd.trim();

      this.clearProperty('historyPosition');
      if ( ! cmd ) return;
      if ( ! ignoreHistory )
        this.addHistory(cmd);

      let blockType = flowParent?.childType || this.Block;

//      this.out.tag('br').start().show(self.showPrompts$).start('b').add('> ').end().add(cmd);
      var block = this.currentBlock = blockType.create({cmd: cmd, flowParent: flowParent}, flowParent);
      flowParent.addFlowChild(block);

      var innerScope = {
        // shell: this,
        block: block,
        eval_: this.eval_.bind(this),
        addValue: block.addValue.bind(block),
        log: block.log.bind(block),
        out: block.out, start: block.out.start.bind(block.out),
        tag: block.out.tag.bind(block.out),
        find: this.findFlowChildByName.bind(this)
      };

      // TODO: move into Block
      with ( this.localScope ) { with ( innerScope ) { with ( this.flowScope ) {
        let scope = { ...(this.scope || {} ), ...this.localScope };
        var r, arg;
        let originalCmd = cmd;
        try {
          r = eval(cmd);
          if ( ! block.flowName ) {
            // For commands like 'cells(2,3)' pickout 'cells' as the block name
            var m = cmd.match(/^\s*([a-zA-Z][a-zA-Z0-9_\$]*)\(/);
            block.flowName = m ? m[1] : 'a';
            // Make sure we aren't duplicating an existing name;
            block.flowName = this.createFlowChildName(block.flowName);
          }
        } catch (x) {
          var i = cmd.indexOf(' ');
          if ( i != -1 ) {
            arg = cmd.substring(i+1).replaceAll('\\n','\n');
            cmd = cmd.substring(0,i);
            r = scope[cmd];
          } else {
            r = scope[cmd];
          }
          if ( r ) {
            block.flowName = this.createFlowChildName(cmd);
          } else {
            console.log(x);
            block.flowName = this.createFlowChildName('error');
//            block.value = foam.lang.StringHolder.create({value: x.toString() + ', ' + originalCmd});
            block.value = this.BadBlock.create({block: block, error: x.message});
            block.error = x.message;
          }
        }

        // Name the block if it hasn't already been named
        if ( ! block.flowName ) block.flowName = this.createFlowChildName('a');
        if ( typeof r === 'function' ) {
          if ( ! block.flowName.startsWith(cmd) )
            block.flowName = this.createFlowChildName(cmd);
          r = arg ? r(arg) : r();
        }
        if ( r instanceof Promise ) {
          try {
            r = await r;
          } catch (x) {
            block.flowName = this.createFlowChildName('error');
            block.value = this.BadBlock.create({block: block, error: x.message});
            block.error = x.message;
          }
        }
      }}}

      if ( ! opt_ignoreSelect ) this.selected = block;

      if ( r ) {
        if ( foam.String.isInstance(r) ) {
          block.value = foam.lang.StringHolder.create({value: r});
          block.out.add(block.value.value$);
        } else if ( foam.Number.isInstance(r) ) {
          block.value = foam.lang.FloatHolder.create({value: r});
          block.out.add(block.value.value$);
        } else if ( foam.Boolean.isInstance(r) ) {
          block.value = foam.lang.BooleanHolder.create({value: r});
          block.out.add(block.value.value$);
        } else if ( foam.Date.isInstance(r) ) {
          block.value = foam.lang.DateTimeHolder.create({value: r});
          block.out.add(block.value.value$);
        } else {
          block.log(r);
        }
      }

      // Don't auto-scroll in presentation-style modes
      if ( this.flowMode.autoscrollEnabled ) {
        this.setTimeout(() => this.scrollToBottom(), 100);
      }

      return block;
    },

    function addFlowChild_(c) {
      this.addToScope(c);
      this.out.add(c);
    },

    function addToScope(c) {
      this.refreshFlowScope();
      c.flowName$.sub(() => this.refreshFlowScope());
      c.value$.sub(() => this.refreshFlowScope());
    },

    function removeFlowChild_(c) {
      this.detachFlowChild(c);
      c.remove();
    },

    function moveFlowChild(childName, parent) {
      // TODO: prevent cycles
      console.log('moveFlowChild', childName, parent.flowName);
      var child = this.findFlowChildByName(childName);
      child.flowParent.removeFlowChild(child);
      // Can not use addFlowChild here as the child is detached in the above remove call, this casues cascade of issues when adding a detached child
      // Better to just push into parent flow children manually and rebuild the script, the script rebuild will build all children in correct context
      // parent.addFlowChild(child);
      parent.flowChildren.push(child);
      this.generateScript();
    },

    function moveFlowChildAfter(childName, target) {
      var findPos = (n, arr) => {
        for ( var i = 0 ; i < arr.length ; i++ ) {
          if ( arr[i] === n ) return i+1;
        }
        return 0;
      };
      console.log('moveFlowChildAfter', childName, target.flowName);

      let child = this.findFlowChildByName(childName);
      let targetFlow = target === this ? this : target.flowParent;
      if ( child == targetFlow ) return;
      // Remove from old position
      console.log('removing', i);
      child.flowParent.removeFlowChild(child);

      // Can not use addFlowChild here as the child is detached in the above remove call, this casues cascade of issues when adding a detached child
      // Better to just push into parent flow children manually and rebuild the script, the script rebuild will build all children in correct context
      let children = [...targetFlow.flowChildren];
      i = findPos(target, children);
      console.log('inserting', i);
      children.splice(i, 0, child);

      targetFlow.flowChildren = children;
      this.generateScript();
    },

    async function save() {
      // This is a hackish solution to the bug that the memento is saved before
      // the last block's name is set. Ideally the block would be named before
      // being added to the flowChildren. Alternatively, the mementoStr could never
      // be created until just before you save, but updating it for every update
      // will make it easy to implement undo/redo in the future.
      var flow = this.value;

      // If this is a new flow (never saved/loaded), check for name collision
      if ( ! flow.version && flow.name ) {
        var existing = await flow.flowDAO.find(flow.name);
        if ( existing ) return this.confirmOverwrite_(flow);
      }

      return this.doSave_();
    },

    function confirmOverwrite_(flow) {
      var self = this;
      return new Promise(function(resolve) {
        var modal = self.ConfirmationModal.create({
          title: 'Flow Name Already Exists',
          modalStyle: 'WARN',
          maxWidth: '35vw',
          closeable: false,
          primaryAction: foam.lang.Action.create({
            name: 'overwrite',
            label: 'Overwrite',
            buttonStyle: 'PRIMARY',
            code: function() { resolve(self.doSave_()); }
          }),
          secondaryAction: foam.lang.Action.create({
            name: 'cancel',
            label: 'Cancel',
            code: function() {
              flow.version = 0;
              resolve();
            }
          })
        });
        modal.add('A Flow named "' + flow.name + '" already exists. Overwrite it?');
        self.add(modal);
      });
    },

    function doSave_() {
      var flow = this.value;

      this.generateScript();
      flow.version++;
      this.mementoMgr.clear();

      // Clear autosave after successful save since changes are now persisted
      return flow.flowDAO.put(this.value).then(ret => {
        this.value.copyFrom(ret);
        this.clearAutosave();
        return ret;
      });
    },

    function setSelectedIndex(i) {
      if ( i == -1 || i >= this.flowChildren.length ) {
        this.selected = this;
      } else {
        this.selected = this.flowChildren[i];
      }
    },

    function selectFromTree(block) {
      /**
       * Select a block from the tree view and scroll it into view.
       * When selecting from the tree, we want to scroll because the block
       * may not be visible. When clicking directly on a block in the center
       * view, no scroll is needed since the block was already visible.
       **/
      this.selected = block;
      // Block scroll during loading to prevent jumping while content is being built
      if ( this.isLoading_ ) return;
      if ( block && block.element_ ) {
        block.element_.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },

    function serializeBlocks(blocks) {
      /** The flow script format: also used for copy/paste of block sub-sets. */
      var json = foam.json.Outputter.create({
        pretty: true,
        strict: true,
        formatDatesAsNumbers: false,
        outputDefaultValues: false,
        useShortNames: false,
        propertyPredicate: function(_, p) { return p.name === 'reactions_' || ( ! p.externalTransient && ! p.networkTransient ); }
      });

      return json.stringify(blocks);
    },

    function updateDependencies(blocks) {
      /** blocks: the parsed script JSON. Edges point from a referenced block to the
          block referencing it, so a block's `dependencies` lists its dependents
          (flowNames, since Flowable.dependencies is name-based -- see its
          treeRowRenderer tooltip/highlight use).

          Node identity is positional (see DependencyScanner): flowChildren is
          flattened here in the same document order the scanner walks the JSON,
          then zipped index-for-index against graph.nodes so a duplicate
          flowName binds each node to its own block instance instead of
          collapsing them onto one. */
      var graph = this.DependencyScanner.create({ ignore: Object.keys(this.localScope) }).scan(blocks);

      var flat    = [];
      var flatten = fs => fs.forEach(f => { flat.push(f); flatten(f.flowChildren); });
      flatten(this.flowChildren);

      var firstByName = {};
      flat.forEach(f => { if ( ! (f.flowName in firstByName) ) firstByName[f.flowName] = f; });

      var idToName = {};
      graph.nodes.forEach(n => { idToName[n.id] = n.name; });

      var dependents = {};
      graph.edges.forEach(e => {
        var sourceName = idToName[e.source];
        var targetName = idToName[e.target];
        (dependents[sourceName] || (dependents[sourceName] = [])).push(targetName);
      });

      flat.forEach(block => {
        block.dependencies = [...new Set(dependents[block.flowName] || [])];
      });

      graph.nodes.forEach((n, i) => {
        var block = flat[i];
        n.block = ( block && block.flowName === n.name ) ? block : firstByName[n.name];
      });

      this.flowGraph_ = graph;
    },

    function generateScriptString() {
      var script = this.serializeBlocks(this.flowChildren);

      try {
        this.updateDependencies(JSON.parse(script));
      } catch (e) {
        console.warn('Dependency scan skipped, script is not strict JSON', e);
      }

      return script;
    },

    function generateScript() {
      this.value.script = this.generateScriptString();
    },

    function maybeRegenScript() {
      // Save/restore feedback_ so we never clear a guard onScriptChange owns mid-load.
      var prev = this.feedback_;
      this.feedback_ = true;
      try {
        this.generateScript();
      } finally {
        this.feedback_ = prev;
      }
    },

    function deleteFlowChild(block) {
      /** A block's `dependencies` names the blocks that read it. Walk them
          breadth-first to the whole group that breaks with it, and offer to
          remove the group in one step. Each block goes out through its parent;
          the merged onFlowChildrenChange then writes the script once, so undo
          brings the whole group back together. */
      var doomed = [ block ];
      var via    = {};
      for ( var i = 0 ; i < doomed.length ; i++ ) {
        doomed[i].dependencies.forEach(name => {
          var d = this.findFlowChildByName(name);
          if ( d && doomed.indexOf(d) == -1 ) { via[name] = doomed[i].flowName; doomed.push(d); }
        });
      }

      var remove = () => doomed.forEach(b => {
        b.deleted_ = true;
        b.flowParent.removeFlowChild(b);
      });

      if ( doomed.length == 1 ) { remove(); return; }

      var others = doomed.slice(1);
      var modal  = this.ConfirmationModal.create({
        title: 'Deleting "' + block.flowName + '"',
        modalStyle: 'DESTRUCTIVE',
        maxWidth: '35vw',
        closeable: false,
        primaryAction: foam.lang.Action.create({
          name: 'deleteAll',
          label: 'Delete all ' + doomed.length,
          code: remove
        })
      });

      modal.add(others.length + ( others.length == 1 ? ' other block depends' : ' other blocks depend' ) +
        ' on it: ' +
        others.map(b => b.flowName + ( via[b.flowName] === block.flowName ? '' : ' (via ' + via[b.flowName] + ')' )).join(', ') +
        '. Remove ' + ( others.length == 1 ? 'it' : 'them' ) + ' too?');
      this.add(modal);
    },

    function renameBack_(block, name) {
      /** Put a name back without the write re-entering onBlockRenamed. */
      this.renaming_ = true;
      try { block.flowName = name; } finally { this.renaming_ = false; }
    },

    function onBlockRenamed(block, oldName, newName) {
      /** A rename changes the block's own name and nothing else -- every reference to
          it elsewhere still spells the old one, so the flow breaks on the next load.
          Name the blocks that reference it, and offer to rewrite them with it. */
      if ( this.isLoading_ || this.renaming_ || ! oldName || ! newName || oldName === newName ) return;

      var live = this.flattenFlow();

      // Two blocks of one name collapse in the flow scope, which binds the last of
      // them and leaves the other unreachable. Bounce the rename instead of landing it.
      if ( live.filter(f => f.flowName === newName).length > 1 ) {
        this.notify('"' + newName + '" is already used by another block.', '', this.LogLevel.ERROR, true);
        this.renameBack_(block, oldName);
        return;
      }

      // `dependencies` was last refreshed while the block still carried its old
      // name, so it still lists the blocks that spell it.
      var dependents = block.dependencies;
      if ( ! dependents.length ) return;

      // Put the old name back while the question is open: a confirmed rename then
      // lands as one script write, name and references together, so undo takes it
      // back in one step, and Cancel has nothing left to undo.
      this.renameBack_(block, oldName);

      var self  = this;
      var modal = this.ConfirmationModal.create({
        title: 'Renaming "' + oldName + '" to "' + newName + '"',
        modalStyle: 'WARN',
        maxWidth: '35vw',
        closeable: false,
        primaryAction: foam.lang.Action.create({
          name: 'renameAndUpdate',
          label: 'Rename and Update References',
          code: function() {
            var blocks = JSON.parse(self.generateScriptString());
            self.DependencyScanner.create({ ignore: Object.keys(self.localScope) }).rewrite(blocks, { [oldName]: newName });
            self.value.script = JSON.stringify(blocks);
          }
        })
      });

      modal.add(dependents.length + ( dependents.length == 1 ? ' other block refers' : ' other blocks refer' ) +
        ' to this name: ' + dependents.join(', ') + '. Update ' + ( dependents.length == 1 ? 'it' : 'them' ) + ' too?');
      this.add(modal);
    },

    async function checkForAutosavedScript(scriptName) {
      // Don't retrieve autosave for unnamed flows or in modes that don't check autosave
      if ( ! scriptName || ! this.flowMode.checksAutosave ) return false;

      // Guard against being called multiple times for the same script
      if ( this.checkingAutosaveFor_ === scriptName ) return false;
      this.checkingAutosaveFor_ = scriptName;

      var autosaveData = this.loadAutosaveData(scriptName);
      if ( ! autosaveData || ! autosaveData.script ) {
        this.checkingAutosaveFor_ = null;
        return false;
      }

      // Check if autosave differs from current script
      if ( autosaveData.script === this.value.script ) {
        // Autosave matches current - no need to prompt
        this.checkingAutosaveFor_ = null;
        return false;
      }

      // Check if we have a saved version in the database
      var savedFlow = null;
      if ( scriptName ) {
        try {
          savedFlow = await this.flowDAO.find(scriptName);
        } catch (e) {
          // Flow doesn't exist in database yet
        }
      }

      // If autosave matches the saved version, no need to prompt
      if ( savedFlow && autosaveData.script === savedFlow.script ) {
        this.clearAutosave();
        this.checkingAutosaveFor_ = null;
        return false;
      }

      // Autosave is different from both current and saved - prompt user
      var self = this;
      return new Promise((resolve) => {
        var modal = self.ConfirmationModal.create({
          title: 'Unsaved Changes Detected',
          modalStyle: 'WARN',
          maxWidth: '35vw',
          closeable: false,
          primaryAction: foam.lang.Action.create({
            name: 'load',
            label: 'Load Changes',
            code: function() {
              self.value.script = autosaveData.script;
              self.clearAutosave(scriptName);
              self.checkingAutosaveFor_ = null;
              resolve(true);  // Return true - autosave was loaded
            }
          }),
          secondaryAction: foam.lang.Action.create({
            name: 'discard',
            label: 'Discard',
            code: function() {
              self.clearAutosave(scriptName);
              self.checkingAutosaveFor_ = null;
              resolve(false);  // Return false - autosave was discarded
            }
          })
        });

        modal.add('There are unsaved changes. Do you want to load them?');
        self.add(modal);
      });
    },

    function treeCellFormatter(e) {
      // Add icon for the flow "block"
      e.add(this.slot(function() {
        return this.E().start(foam.u2.tag.Image, {
          glyph: 'flow',
          embedSVG: true
        }).addClass(this.myClass('element-row-icon')).end();
      }));
    },

    function isChildLocked_() {
      if ( ! this.value.childLock ) return false;
      this.notify('This Flow is locked: blocks cannot be added, moved or deleted.', '', this.LogLevel.WARN, true);
      return true;
    }
  ],

  actions: [
    {
      name: 'helpKey',
      isAvailable: function(flowMode, input_) {
        return flowMode.showsHelpKey && input_.element_ === document.activeElement;
      },
      code: function() { this.eval_('help'); },
      keyboardShortcuts: [ 'f1' ]
    },
    {
      name: 'focusInput',
      code: function() { this.input_.focus(); },
      keyboardShortcuts: [ 'ctrl-`' ]
    },
    {
      name: 'toggleMode',
      // You can do this.showPrompts = true|false; from flow scripts
      code: function() {
        // Check if escape toggle is allowed for this mode
        if ( ! this.flowMode.allowsEscapeToggle ) return;

        var target = this.flowMode.getToggleTarget();
        if ( target ) {
          this.flowMode = target;
        }

        // After toggleMode is executed the app may no longer have focus so thee
        // keyboard shortcut won't work. Set focus to something so if you user presses escape again
        // they can toggle back.
        setTimeout(() => {
          var focusable      = this.el_().querySelectorAll('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
          var firstFocusable = focusable[1];
          firstFocusable.focus();

          // The above is a backup plan in case the primary input isn't available, but prefer the main input if available:
          try { this.input_.focus(); } catch (x) {}
        }, 100);
      },
      keyboardShortcuts: [ 'escape' ]
    },
    {
      name: 'minimizeLoading',
      buttonStyle: foam.u2.ButtonStyle.SECONDARY,
      size: 'SMALL',
      themeIcon: 'minus',
      label: '',
      code: function() {
        this.isLoadingMinimized_ = true;
      }
    },
    {
      name: 'stepUpHistory',
      isAvailable: function(input_) { return input_.element_ == document.activeElement; },
      code: function() {
        this.historyPosition = foam.Number.clamp(0, this.historyPosition+1, this.history_.length);
        this.input = this.history_[this.history_.length - this.historyPosition] ?? '';
      },
      keyboardShortcuts: [ 'arrowup' ]
    },
    {
      name: 'stepDownHistory',
      isAvailable: function(input_) { return input_.element_ == document.activeElement; },
      code: function() {
        this.historyPosition--;
        this.input = this.history_[this.history_.length - this.historyPosition] ?? '';
      },
      keyboardShortcuts: [ 'arrowdown' ]
    },
    {
      name: 'clear',
      code: function() {
        // Don't clear if the flow is locked
        if ( this.isChildLocked_() ) return;

        this.clearFlow();
        this.focusInput();
        this.flowName = '';
      },
      keyboardShortcuts: [ 'meta-k', 'ctrl-k' ]
    },
    {
      name: 'selectionUp',
      keyboardShortcuts: [ 'shift-arrowup' ],
      isAvailable: function(input_) { return input_.element_ == document.activeElement; },
      code: function() {
        var i = this.flowChildren.findIndex(o => o === this.selected);
        this.setSelectedIndex(i == -1 ? this.flowChildren.length-1 : i-1);
      }
    },
    {
      name: 'selectionDown',
      keyboardShortcuts: [ 'shift-arrowdown' ],
      isAvailable: function(input_) { return input_.element_ == document.activeElement; },
      code: function() {
        var i = this.flowChildren.findIndex(o => o === this.selected);
        this.setSelectedIndex(i+1);
      }
    }
  ],

  listeners: [
    {
      name: 'onScriptNameChange',
      code: function(_, __, ___, evt) {
        // evt contains: { instance_, obj, prop, oldValue }
        var oldValue = evt.oldValue;
        var newValue = this.value.name;

        // When script name changes, check if there's existing autosave for new name
        if ( oldValue === newValue ) return;
        if ( ! this.flowMode.checksAutosave ) return;

        // Don't show modal during initial load - checkForAutosavedScript handles that
        if ( this.isLoading_ || this.checkingAutosaveFor_ ) return;

        // Check if the new name has existing autosave data that differs from current
        var existingData = this.loadAutosaveData(newValue);

        if ( existingData && existingData.script !== this.value.script ) {
          // There's already autosaved data for the new name that differs from current
          var self = this;
          var modal = this.ConfirmationModal.create({
            title: 'Existing Unsaved Changes',
            modalStyle: 'WARN',
            maxWidth: '35vw',
            closeable: false,
            primaryAction: foam.lang.Action.create({
              name: 'load',
              label: 'Load Changes',
              code: function() {
                self.value.script = existingData.script;
              }
            }),
            secondaryAction: foam.lang.Action.create({
              name: 'overwrite',
              label: 'Keep Current',
              code: function() {
                // Keep current changes - autosave will naturally update with current script
              }
            })
          });

          modal.add('The script name "' + newValue + '" already has different unsaved changes. Load those changes, or keep your current changes?');
          this.add(modal);
        }

        // Clean up old autosave entries (from intermediate typing states)
        if ( oldValue ) {
          this.clearAutosave(oldValue);
        }
      }
    },
    {
      name: 'onClick',
      // TODO: introduce a merge delay so that cut&paste still works
      // but a better solution might be to wait for a keypress then set the focus
      // and copy the key
      isMerged: true,
      mergeDelay: 600,
      code: function() { this.input_.focus(); }
    },
    {
      name: 'onScriptChange',
      code: async function() {
        if ( this.feedback_ ) return;
        this.feedback_ = true;
        this.isLoading_ = true;
        try {
          var currentBlockName = (this.selected || this).flowName;

          this.clearFlow();

          var script = this.value.script;
          await this.includeScript(script);

          // The loaded/restored script may not be a generateScript() fixed
          // point (e.g. hand-written scripts, or scripts saved before a
          // serialization change). Canonicalize it now WITHOUT recording a
          // memento; otherwise the merged onFlowChildrenChange regen that
          // follows every replay registers as a user edit, re-pushing the
          // just-restored state onto the undo stack and clearing the redo
          // stack, which leaves undo/redo apparently doing nothing.
          var canonical = this.generateScriptString().trim();
          if ( canonical !== this.value.script ) this.mementoMgr.restore(canonical);

          this.selected = ( currentBlockName == this.flowName ) ?
            this :
            ( this.findFlowChildByName(currentBlockName) || this );
          this.value.loadComplete.pub();
        } finally {
          this.feedback_ = false;
          this.isLoading_ = false;

          // A capture collects the load it armed and no more: dropping the buffer
          // here bounds it to one load even when includeScript throws.
          this.perfCapture_ = null;

          // Reset progress counters
          this.loadingProgress_ = 0;
          this.totalBlocks_ = 0;
          this.loadingPercentage_ = 0;
        }
      }
    },
    {
      name: 'onFlowChildrenChange',
      isMerged: true,
      delay: 500,
      code: function() {
        // Skip regen during load: serializing a half-built flow clobbers the real script.
        if ( this.isLoading_ ) return;
        this.maybeRegenScript();
        this.saveScriptToLocalStorage();
      }
    },
    {
      name: 'saveScriptToLocalStorage',
      isMerged: true,
      delay: 250,
      code: function() {
        // Don't auto-save in modes that don't support autosave
        if ( ! this.flowMode.autosaveEnabled ) return;

        if ( ! this.value || ! this.value.script ) return;

        // Don't save unnamed flows to local storage
        if ( ! this.value.name ) return;

        // Only autosave if there are unsaved changes (revision > 0)
        if ( this.value.revision > 0 ) {
          var autosaveData = {
            script: this.value.script
          };
          this.window.localStorage[this.getAutosaveKey()] = JSON.stringify(autosaveData);
        } else {
          // No unsaved changes - clear autosave
          this.clearAutosave();
        }
      }
    }
  ]
});
