/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */


foam.CLASS({
  package: 'foam.core.reflow',
  name: 'ReflowToolBar',
  extends: 'foam.u2.View',

  requires: [
    'foam.core.reflow.ToolbarControl',
    'foam.mlang.sink.Count',
    'foam.u2.LoadingSpinner'
  ],

  imports: [ 'showPrompts','toolbarControlDAO', 'data as importedData', 'isChildLocked?', 'promptMode? as pinnedPromptMode' ],

  css: `
    << {
      position: relative;
      margin-block-end: 0;
      display: inline-flex;
      width: 100%;
      align-items: center;
      position: sticky;
      justify-content: space-between;
      bottom: 0;
      padding: 10px 16px;
      border-top: 1px solid $borderLight;
    }
    << > :lastChild {
      flex-shrink: 0;
    }
    <<input-field-container {
      display: flex;
      align-items: center;
      gap: 10px;
      flex: 1;
    }

  `,

  properties: [
    {
      name: 'data',
      factory: function() {
        return this.importedData;
      }
    },
    {
      class: 'StringArray',
      name: 'promptModes'
    },
    {
      class: 'String',
      name: 'promptMode',
      postSet: function(o, n) { localStorage.promptMode2 = n; },
      factory: function() {
        return localStorage.promptMode2 || foam.core.reflow.ToolbarControl.TOOLBAR.value;
      },
      view: function(_, X) {
        return {
          class: 'foam.u2.view.ChoiceView',
          choices$: X.data.promptModes$.map(modes =>
            (modes || []).map(m => [m, foam.String.labelize(m)])
          )
        };
      }
    },
    {
      class: 'String',
      name: 'mode_',
      documentation: 'The toolbar shown: the one the Console pins (Console.promptMode), else the user\'s own choice.',
      expression: function(pinnedPromptMode, promptMode) { return pinnedPromptMode || promptMode; }
    },
    {
      class: 'Boolean',
      name: 'hasControls'
    },
    {
      class: 'Boolean',
      name: 'childLocked_',
      expression: function(isChildLocked) {
        return !! isChildLocked;
      }
    }
  ],

  methods: [
    function render() {
      let self = this;
      this.updatePromptModes();
      this.updateHasControls();
      this.onDetach(this.showPrompts$.sub(this.updateHasControls));
      this.onDetach(this.mode_$.sub(this.updateHasControls));

      this.
        addClass().
        show(this.slot(function(hasControls, childLocked_) {
          return hasControls && ! childLocked_;
        })).
        start().
          addClass(this.myClass('input-field-container')).
          add(this.dynamic(function(mode_) {
            self.toolbarControlDAO
              .where(self.EQ(self.ToolbarControl.TOOLBAR, mode_))
              .select().then(result => {
                result.array
                  .sort((a, b) => (a.order || 0) - (b.order || 0))
                  .forEach(c => {
                    this.tag({class: c.view, data: self.data});
                  });
              });
          })).
          // A block is only added to the flow once its command has finished, so
          // the prompt is where a running command has to report itself.
          start('span').
            attrs({ role: 'status', 'aria-live': 'polite' }).
            show(self.data.currentBlock$.dot('isLoading_')).
            tag(this.LoadingSpinner, { size: 16 }).
          end().
        end().
        startContext({ data: this }).
          start().
            show(this.slot(function(promptModes, pinnedPromptMode) {
              return promptModes && promptModes.length > 1 && ! pinnedPromptMode;
            })).
            add(this.PROMPT_MODE).
          end().
        endContext();
    }
  ],

  listeners: [
    {
      name: 'updateHasControls',
      isMerged: true,
      code: function() {
        if ( ! this.showPrompts ) {
          this.hasControls = false;
          return;
        }
        this.toolbarControlDAO
          .where(this.EQ(this.ToolbarControl.TOOLBAR, this.mode_))
          .select(this.Count.create())
          .then(count => { this.hasControls = count.value > 0; });
      }
    },
    {
      name: 'updatePromptModes',
      isMerged: true,
      code: function() {
        this.toolbarControlDAO.select().then(result => {
          const modes = Array.from(
            new Set(
              result.array
                .map(c => c.toolbar || foam.core.reflow.ToolbarControl.TOOLBAR.value)
                .filter(Boolean)
            )
          ).sort();

          this.promptModes = modes;
        });
      }
    }
  ]
});
