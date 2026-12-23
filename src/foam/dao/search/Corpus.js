/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao.search',
  name: 'Corpus',

  implements: [ 'foam.lang.Axiom' ],

  documentation: `
    Names the text columns a ranked search, such as similarity or BM25, reads for a model, 
    declared as corpus: [ 'instruction' ]. The text is what an embedding or a BM25 index
    is built from: the columns' values, without property names, one per line.
    Inherited, and a subclass's own corpus replaces it. A column that does not
    exist, is not text, or needs a read permission fails the build, since search
    copies the text where PermissionedPropertyDAO cannot hide it.
  `,

  javaImports: [
    'foam.lang.ClassInfo',
    'foam.lang.PropertyInfo',
    'foam.util.SafetyUtil'
  ],

  properties: [
    {
      class: 'String',
      name: 'name',
      value: 'corpus'
    },
    {
      class: 'StringArray',
      name: 'columns'
    }
  ],

  methods: [
    function installInClass(cls) {
      if ( ! this.columns.length ) throw new Error(cls.id + ': corpus lists no columns.');

      this.columns.forEach(n => {
        var prop = cls.getAxiomByName(n);
        if ( ! foam.lang.Property.isInstance(prop) )
          throw new Error(cls.id + ': corpus column ' + n + ' is not a property.');
        if ( ! foam.lang.String.isInstance(prop) )
          throw new Error(cls.id + ': corpus column ' + n + ' is not text.');
        if ( prop.readPermissionRequired )
          throw new Error(cls.id + ': corpus column ' + n + ' needs a read permission, which search would bypass.');
      });
    },
    {
      name: 'text',
      type: 'String',
      args: 'foam.lang.FObject obj',
      documentation: 'The non-empty values of columns, one per line.',
      code: function(obj) {
        return this.columns.map(n => obj[n]).filter(v => v).join('\n');
      },
      javaCode: `
        StringBuilder sb   = new StringBuilder();
        ClassInfo     info = obj.getClassInfo();
        for ( String n : getColumns() ) {
          String value = (String) ((PropertyInfo) info.getAxiomByName(n)).get(obj);
          if ( SafetyUtil.isEmpty(value) ) continue;
          if ( sb.length() > 0 ) sb.append('\\n');
          sb.append(value);
        }
        return sb.toString();
      `
    }
  ],

  javaCode: `
    // The corpus text of obj from its own class's corpus, inherited or
    // overridden; "" when the class declares none.
    public static String textOf(foam.lang.FObject obj) {
      Corpus corpus = (Corpus) obj.getClassInfo().getAxiomByName("corpus");
      return corpus == null ? "" : corpus.text(obj);
    }
  `
});
