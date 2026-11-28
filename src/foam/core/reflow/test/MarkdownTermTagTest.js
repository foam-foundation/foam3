/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.test',
  name: 'MarkdownTermTagTest',
  extends: 'foam.core.test.JSTest',

  documentation: `
    A <term> in markdown shows the text written between its tags, once, and
    the term itself when there is none; either way it looks up the term's
    definition.
  `,

  requires: [
    'foam.u2.markdown.TermReference',
    'foam.u2.view.MarkdownView'
  ],

  methods: [
    async function runTest(x) {
      var self = this;
      // The view renders through a dynamic(), so its children land a tick later.
      var render = async md => {
        var v = self.MarkdownView.create({ data: md }, x);
        v.write(x.document.body);
        await new Promise(r => setTimeout(r, 50));
        return v;
      };
      var find = (e, test) => {
        if ( test(e) ) return e;
        for ( var c of e.childNodes || [] ) {
          var r = find(c, test);
          if ( r ) return r;
        }
      };
      var term = v => find(v, e => self.TermReference.isInstance(e));
      var def  = '<def term="DAO" definition="Data Access Object."></def>\n\n';

      var v = await render(def + 'A <term term="DAO"></term> stores objects.');
      var t = term(v);
      x.test(t && t.el_().textContent === 'DAO', 'an empty term shows the term, got ' + ( t && t.el_().textContent ));
      x.test(t && t.definition === 'Data Access Object.', 'an empty term finds its definition, got ' + ( t && t.definition ));
      v.remove();

      v = await render(def + 'Two <term term="DAO">DAOs</term> store objects.');
      t = term(v);
      x.test(t && t.el_().textContent === 'DAOs', 'a term with text shows that text once, got ' + ( t && t.el_().textContent ));
      x.test(t && t.definition === 'Data Access Object.', 'a term with text finds its definition, got ' + ( t && t.definition ));
      v.remove();
    }
  ]
});
