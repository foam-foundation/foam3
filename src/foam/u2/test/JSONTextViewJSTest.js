/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.test',
  name: 'JSONTextViewJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `JSONTextView turns the text typed into it back into its value: FOAM's own JSON,
    keys quoted or not, as an object, and a plain JSON value as itself. Text that does not parse,
    or names a class that is not found, shows an error and keeps the value. A field changed by
    another view shows in the text.`,

  requires: [
    'foam.core.menu.LinkMenu',
    'foam.core.menu.Menu',
    'foam.mlang.predicate.True',
    'foam.u2.view.JSONTextView'
  ],

  methods: [
    async function runTest(x) {
      var menu = this.Menu.create({ id: 'a', label: 'A', handler: this.LinkMenu.create({ link: '#a' }) }, x);
      var view = this.JSONTextView.create({ data$: menu.handler$ }, x);

      view.data_ = '{\n\tclass: "foam.core.menu.LinkMenu",\n\tlink: "#b"\n}';
      x.test(this.LinkMenu.isInstance(menu.handler) && menu.handler.link === '#b' && view.error === '',
        'unquoted keys, as the view writes them, become the object; got ' + foam.json.stringify(menu.handler) + ', error "' + view.error + '"');

      view.data_ = '{"class":"foam.core.menu.LinkMenu","link":"#c"}';
      x.test(this.LinkMenu.isInstance(menu.handler) && menu.handler.link === '#c',
        'quoted keys become the object; got ' + foam.json.stringify(menu.handler));

      var kept = menu.handler;
      view.data_ = '{class: "foam.core.menu.LinkMenu", link: ';
      x.test(menu.handler === kept && view.error === view.INVALID_JSON,
        'text that does not parse keeps the value and shows "' + view.INVALID_JSON + '"; got error "' + view.error + '"');

      view.data_ = '{class: "foam.core.menu.LinkMenu", link: "#d"}';
      x.test(menu.handler.link === '#d' && view.error === '', 'the next good text clears the error');

      var predView = this.JSONTextView.create({ data$: menu.readPredicate$ }, x);
      predView.data_ = '{class: "foam.mlang.predicate.True"}';
      var pred = menu.readPredicate;
      predView.data_ = '{class: "foam.mlang.predicate.Tru"}';
      x.test(this.True.isInstance(pred) && menu.readPredicate === pred && predView.error === predView.INVALID_JSON,
        'a misspelt class keeps the predicate and shows "' + predView.INVALID_JSON + '"; got ' + foam.json.stringify(menu.readPredicate) + ', error "' + predView.error + '"');

      view.write(x.document.body);
      menu.handler.link = '#e';
      x.test(view.data_.indexOf('#e') !== -1,
        'a field changed on the same object, as a DetailView beside it does, shows in the text; got ' + view.data_);
      view.remove();

      var plain = this.JSONTextView.create({ data: 'Hello' }, x);
      plain.data_ = '"World"';
      x.test(plain.data === 'World', 'a JSON string becomes the string; got ' + JSON.stringify(plain.data));
    }
  ]
});
