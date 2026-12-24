/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao.search.test',
  name: 'CorpusTestNote',

  documentation: 'Declares no corpus.',

  properties: [
    { class: 'String', name: 'id' },
    { class: 'String', name: 'title' },
    { class: 'String', name: 'body' }
  ]
});


foam.CLASS({
  package: 'foam.dao.search.test',
  name: 'CorpusTestIndexedNote',
  extends: 'foam.dao.search.test.CorpusTestNote',

  corpus: [ 'title', 'body' ]
});


foam.CLASS({
  package: 'foam.dao.search.test',
  name: 'CorpusTestInheritedNote',
  extends: 'foam.dao.search.test.CorpusTestIndexedNote'
});


foam.CLASS({
  package: 'foam.dao.search.test',
  name: 'CorpusTestTitleNote',
  extends: 'foam.dao.search.test.CorpusTestIndexedNote',

  corpus: [ 'title' ]
});


foam.CLASS({
  package: 'foam.dao.search.test',
  name: 'CorpusTest',
  extends: 'foam.core.test.Test',

  documentation: `A model's corpus text is its corpus columns' non-empty values, one per
    line; a subclass inherits the corpus or replaces it with its own.`,

  javaImports: [
    'foam.dao.search.Corpus'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        expect(Corpus.textOf(new CorpusTestNote.Builder(x).setTitle("t").setBody("b").build()), "",
          "a model without a corpus has no corpus text");
        expect(Corpus.textOf(new CorpusTestIndexedNote.Builder(x).setTitle("t").setBody("b").build()), "t\\nb",
          "the columns' values, one per line");
        expect(Corpus.textOf(new CorpusTestIndexedNote.Builder(x).setBody("b").build()), "b",
          "an empty value is skipped");
        expect(Corpus.textOf(new CorpusTestInheritedNote.Builder(x).setTitle("t").setBody("b").build()), "t\\nb",
          "a subclass inherits its parent's corpus");
        expect(Corpus.textOf(new CorpusTestTitleNote.Builder(x).setTitle("t").setBody("b").build()), "t",
          "a subclass's own corpus replaces its parent's");
      `
    }
  ]
});
