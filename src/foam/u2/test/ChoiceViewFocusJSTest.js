/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.test',
  name: 'ChoiceViewFocusJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `A ChoiceView keeps its select while a person uses it: making a choice, or choices
    that come late, never draw a new select, which would lose the keyboard focus. The read-only
    words still follow the choice, and a change of mode still switches between select and words.`,

  requires: [ 'foam.u2.view.ChoiceView' ],

  methods: [
    {
      name: 'runTest',
      code: async function(x) {
        async function until(f) {
          for ( var i = 0 ; i < 100 && ! f() ; i++ ) await new Promise(r => setTimeout(r, 20));
          return f();
        }
        // a redraw comes a moment after the change, so "the same select" is only true once that moment is over
        async function keepsSelect() {
          for ( var i = 0 ; i < 15 ; i++ ) {
            if ( select() !== first ) return false;
            await new Promise(r => setTimeout(r, 20));
          }
          return true;
        }
        var RW = foam.u2.DisplayMode.RW, RO = foam.u2.DisplayMode.RO;

        var view = this.ChoiceView.create({ choices: [ [ 'a', 'Apple' ], [ 'b', 'Banana' ] ], data: 'a', mode: RW }, x);
        view.write();
        var select = () => view.element_.querySelector('select');
        var picked = () => select() && select().options[select().selectedIndex]?.text;
        var first  = select();
        x.test(await until(() => picked() === 'Apple'), 'the select shows the choice it was given, got "' + picked() + '"');

        first.focus();
        first.selectedIndex = 1;
        first.dispatchEvent(new Event('change'));
        x.test(await until(() => view.data === 'b' && picked() === 'Banana'), 'picking Banana sets the data and shows Banana');
        x.test(await keepsSelect(), 'making a choice keeps the same select');
        x.test(document.activeElement === first, 'and the keyboard focus stays on it');

        view.data = 'a';
        x.test(await until(() => picked() === 'Apple') && await keepsSelect(), 'a choice made in code shows in the same select');

        // choices from a slow answer: the picked one gets its real words
        view.choices = [ [ 'a', 'Apple pie' ], [ 'b', 'Banana' ], [ 'c', 'Cherry' ] ];
        x.test(await until(() => picked() === 'Apple pie') && await keepsSelect(), 'choices that come late show in the same select, got "' + picked() + '"');

        view.mode = RO;
        x.test(await until(() => ! select() && view.element_.innerText.trim() === 'Apple pie'),
          'read-only shows the words and no select, got "' + view.element_.innerText + '"');
        view.data = 'c';
        x.test(await until(() => view.element_.innerText.trim() === 'Cherry'), 'the read-only words follow the choice, got "' + view.element_.innerText + '"');

        view.mode = RW;
        x.test(await until(() => picked() === 'Cherry'), 'back in edit mode the select shows the same choice, got "' + picked() + '"');
        view.remove();
      }
    }
  ]
});
