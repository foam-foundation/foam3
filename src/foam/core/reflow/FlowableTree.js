/**
 * @license
 * Copyright 2024 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow',
  name: 'FlowableTree',
  extends: 'foam.u2.View',

  imports: [ 'moveFlowChild', 'moveFlowChildAfter', 'copyChild', 'selectFromTree', 'isChildLocked?' ],

  css: `
    << {
      width: 100%;
    }
    << table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
      padding-top: 8px;
    }
    << table td {
      display: flex;
      justify-content: space-between;
      padding: 10px 8px;
      align-items: center;
      cursor: pointer;
      border: 1px solid $borderLight;
      border-radius: 4px;
      border-spacing: 0!important;
    }

    << table td .close button {
      padding: 4px;
    }

    @keyframes spin {
      0% { transform: rotate(0deg); }
      100% { transform: rotate(360deg); }
    }

    <<selected {
      background: $backgroundTertiary;
      font-weight: $font-regular;
    }
    <<left-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px;
      border-bottom: 1px solid $borderLight;
      font-weight: bold;
      font-size: 16px;
    }

    <<icon-holder {
      display: flex;
      justify-content: center;
      align-items: center;
    }
    <<element-row {
      padding: 10px;
    }
    <<element-row-content {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    << table td<<moveTarget {
      background: transparent;
      border: none;
      width: 100%;
      height: 8px;
      padding: 0;
      margin: 0;
    }
    << table td<<activeTarget {
      background: $backgroundBrandTertiary;
    }
    <<dragTarget {
      transform: translate(0, 0);
      opacity: 0.95;
      background: $backgroundDefault;
    }
    <<context-menu {
      position: fixed;
      background: $backgroundDefault;
      border: 1px solid $borderLight;
      border-radius: 4px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
      z-index: $z-popup;
      padding: 4px 0;
      min-width: 120px;
    }
    <<context-menu-item {
      padding: 8px 16px;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
    }
    <<context-menu-item:hover {
      background: $backgroundSecondary;
    }
  `,

  messages: [
    { name: 'HIDE', message: 'Hide' },
    { name: 'SHOW', message: 'Show' }
  ],

  properties: [
    'selected',
    {
      name: 'softSelected'
    },
    {
      class: 'Boolean',
      name: 'isMenuOpen',
      value: true
    },
    {
      class: 'Boolean',
      name: 'childLocked_',
      expression: function(isChildLocked) {
        return !! isChildLocked;
      }
    },
    'contextMenuData',
    'contextMenuVisible'
  ],

  listeners: [
    function hideContextMenu() { this.contextMenuVisible = false; }
  ],

  methods: [
    function renderClosed(e) {
      var self = this;
      e.start().addClass(this.myClass('icon-holder'))
        .startContext({ data: this })
          .tag(this.MENU_CONTROL)
        .endContext()
      .end();
    },

    function renderOpened(e) {
      e.start().addClass(this.myClass('left-container'))
        .start().addClass(this.myClass('left-header'))
          .start('span').add('Contents').end()
          .startContext({ data: this })
            .tag(this.MENU_CONTROL)
          .endContext()
        .end()
        .start('table')
          .attr('cellpadding', '0')
          .attr('cellspacing', '0')
          .call(this.branch, [this, this.data, 0])
        .end();
    },

    function render() {
      var self = this;
      this.addClass();
      this.add(this.dynamic(function(isMenuOpen) {
        if ( isMenuOpen ) {
          self.renderOpened(this);
        } else {
          self.renderClosed(this);
        }
      }));

      // Add context menu
      this.add(this.dynamic(function(contextMenuVisible, contextMenuData) {
        if ( contextMenuVisible && contextMenuData ) {
          this.start('div')
            .addClass(self.myClass('context-menu'))
            .style({
              left: contextMenuData.x + 'px',
              top: contextMenuData.y + 'px'
            })
            .start('div')
              .addClass(self.myClass('context-menu-item'))
              .on('click', () => {
                contextMenuData.item.shown = ! contextMenuData.item.shown;
                self.contextMenuVisible = false;
              })
              .add(contextMenuData.item.shown ? self.HIDE : self.SHOW)
            .end()
            .start('div')
              .addClass(self.myClass('context-menu-item'))
              .on('click', () => {
                self.copyChild(contextMenuData.item.flowName);
                self.contextMenuVisible = false;
              })
              .add('Duplicate')
            .end()
          .end();
        }
      }));

      // Hide context menu on click outside
      // The document outlives this view, so take the listener off when the
      // view goes; left on, it keeps the tree and its data in memory.
      this.document.addEventListener('click', this.hideContextMenu);
      this.onDetach(() => this.document.removeEventListener('click', this.hideContextMenu));
    },

    function branch(self, data, depth) {
      this.add(data.dynamic(function (flowName) {
        this.
        start('tr').
          on('mouseover',   () => self.softSelected = data).
          on('mouseout',    () => self.softSelected = null).
          on('click',       () => self.selectFromTree(data)).
          on('dblclick',    () => data.expanded = ! data.expanded).
          on('contextmenu', (e) => self.onContextMenu(e, data)).
          start('td').
            attrs({draggable: 'true'}).
            call(function() {
              this.
              on('dragstart', self.onDragStart.bind(self, data, this)).
              on('dragenter', self.onDragOver.bind(self, data, this)).
              on('dragleave', self.onDragLeave.bind(self, this)).
              on('dragover',  self.onDragOver.bind(self, data, this)).
              on('drop',      self.onDrop.bind(self, data, this));
            }).
            addClass(self.myClass('element-row')).
            style({'marginLeft': (depth * 12) + 'px'}).
            enableClass(self.myClass('selected'), self.selected$.map(s => s === data)).
            start().
              addClass(self.myClass('element-row-content')).
              call(function() { data.treeCellFormatter(this); }).
              call(function() { data.treeRowRenderer(this); }).
            end().
            add(data?.dynamic(function(value$loading) {
              if ( value$loading )
                this.start(foam.u2.LoadingSpinner, { size: '1.6rem' });
            })).
            callIf(data.flowParent, function() {
              this.start().
                addClass('close').
                startContext({ data: data }).tag(self.CLOSE).endContext().
              end();
            }).
          end().
        end().
        start('tr').
          start('td').
            addClass(self.myClass('moveTarget')).
            call(function() {
              this.
              on('dragenter', self.onDragOver.bind(self, data, this)).
              on('dragover',  self.onDragOver.bind(self, data, this)).
              on('dragleave', self.onDragLeave.bind(self, this)).
              on('drop',      self.onMove.bind(self, data, this));
            }).
          end().
        end();
      }));

      this.add(data.dynamic(function (flowChildren) {
        this.forEach(flowChildren, d => {
          this.call(self.branch, [self, d, depth+1]);
        });
      }))
    },

    function onDragStart(row, el, e) {
      // Child lock disables this action
      if ( this.childLocked_ ) {
        e.preventDefault();
        return;
      }

      e.dataTransfer.setData('application/x-foam-obj-id', row.flowName);
      // console.log('onDragStart', e, row.flowName);
      el.addClass(this.myClass('dragTarget'));
      e.stopPropagation();
    },

    function onDragOver(row, el, e) {
      el.addClass(this.myClass('activeTarget'));
      // console.log('onDragOver', e);
      if ( ! e.dataTransfer.types.some(m => m === 'application/x-foam-obj-id') )
        return;

      var src = e.dataTransfer.getData('application/x-foam-obj-id');

      // console.log('onDragOver', e);
      // console.log('over', src, '->', row.flowName);

      // if ( src === row.flowName ) return;

      e.preventDefault();
      e.stopPropagation();
    },

    function onDragLeave(el) {
      el.removeClass(this.myClass('activeTarget'));
    },

    function onDrop(row, el, e) {
      /** Dropped on another row to cause a change of parent. **/
      el.removeClass(this.myClass('activeTarget'));
      // console.log('onDrop', e, row.flowName);
      if ( ! e.dataTransfer.types.some(m => m === 'application/x-foam-obj-id') )
        return;

      var src = e.dataTransfer.getData('application/x-foam-obj-id');

      if ( src === row.flowName || row.flowParent.flowName === src ) return;

      e.preventDefault();
      e.stopPropagation();

      // console.log('drop', src, '->', row.flowName);

      this.moveFlowChild(src, row);
    },

    function onMove(row, el, e) {
      /** Dropped on a space after a row to cause a move. **/
      el.removeClass(this.myClass('activeTarget'));
      // console.log('onMove', e, row.flowName);
      if ( ! e.dataTransfer.types.some(m => m === 'application/x-foam-obj-id') )
        return;

      var src = e.dataTransfer.getData('application/x-foam-obj-id');

      e.preventDefault();
      e.stopPropagation();

      // console.log('move', src, '->', row.flowName);

      this.moveFlowChildAfter(src, row);
    },

    function onContextMenu(e, data) {
      // Child lock disables this
      if ( this.childLocked_ ) return;

      e.preventDefault();
      e.stopPropagation();

      this.contextMenuData = {
        x: e.clientX,
        y: e.clientY,
        item: data
      };
      this.contextMenuVisible = true;
    }
  ],

  actions: [
    {
      name: 'close',
      label: '',
      themeIcon: 'close',
      buttonStyle: 'TERTIARY',
      size: 'SMALL',
      isAvailable: function(isChildLocked) {
        return ! isChildLocked;
      },
      code: function() {
        var root = this.flowRoot();
        if ( root.isChildLocked_() ) return;
        root.deleteFlowChild(this);
      }
    },
    {
      name: 'menuControl',
      label: '',
      ariaLabel: 'Open/Close Menu',
      themeIcon: 'sidebar',
      buttonStyle: 'TERTIARY',
      size: 'SMALL',
      code: function() {
        this.isMenuOpen = ! this.isMenuOpen;
      }
    }
  ]
});
