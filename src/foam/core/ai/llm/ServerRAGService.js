/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ai.llm',
  name: 'ServerRAGService',
  implements: [ 'foam.ai.llm.RAGService' ],

  documentation: `
    ask(): the question is embedded, the nearest chunks of the given DAOs are
    found among the records the caller can read (ReadableSourcePredicate
    checks each chunk's record as the caller), and llmService answers from
    them. A question no readable record covers goes to the model without
    documents, or, with requireRetrievedContext, gets no answer and costs no model call.
    A search costs one authorized find per source record of the given DAOs
    in the index: the predicate looks each record up once, however many
    chunks it has, before any chunk is scored, so the cost grows with the
    number of records and not with what the caller can read. A question whose vector has another length than
    the stored ones, e.g. after a switch of embedding model before the
    records are embedded again, finds no chunk and is answered "not answered".
  `,

  javaImports: [
    'foam.ai.llm.CompletionRequest',
    'foam.ai.llm.LLMOptions',
    'foam.ai.llm.LLMResponse',
    'foam.ai.llm.LLMService',
    'foam.ai.llm.RAGAnswer',
    'foam.ai.llm.RAGSource',
    'foam.ai.vector.CosineComparator',
    'foam.ai.vector.EmbeddingService',
    'foam.ai.vector.VectorEmbedding',
    'foam.core.ai.vector.ReadableSourcePredicate',
    'foam.dao.ArraySink',
    'foam.dao.DAO',
    'foam.mlang.MLang',
    'foam.util.SafetyUtil',
    'java.util.ArrayList',
    'java.util.Arrays',
    'java.util.LinkedHashMap',
    'java.util.List',
    'java.util.Locale',
    'java.util.Map'
  ],

  constants: [
    {
      // What the prompt asks the model to reply when the documents hold no answer
      name: 'NO_ANSWER',
      type: 'String',
      value: 'NO_ANSWER'
    }
  ],

  properties: [
    {
      class: 'Int',
      name: 'retrievalLimit',
      value: 10,
      documentation: 'How many of the nearest chunks are read.'
    },
    {
      class: 'Float',
      name: 'minScore',
      value: 0.25,
      javaValue: '0.25f',
      documentation: `The lowest cosine score a chunk needs to count as close to the question.
        Measured on a sample set with openai:text-embedding-3-small, a question the docs cover
        scored 0.28 to 0.57 on its best chunks and an unrelated one ("What is the capital of
        France?") 0.11 to 0.18. Below
        it a chunk is neither sent to the model nor offered as a closest doc, so an unrelated
        question gets no documents (and, with requireRetrievedContext, no model call). Tune it with the
        embedding model.`
    },
    {
      class: 'Int',
      name: 'maxQuestionChars',
      value: 2000,
      documentation: `The longest question read, in characters; a longer one is cut there. The
        question goes whole into the embedding call and the prompt, so a pasted page would cost both.`
    },
    {
      class: 'Int',
      name: 'contextChars',
      value: 18000,
      documentation: `The most characters of chunks sent to the model, about 4,500 tokens.
        Counted in characters because one chunk can be 7,000 characters long.`
    },
    {
      class: 'String',
      name: 'systemPrompt',
      value: `Answer the user's question using only the documents below. Each document starts with its number in square brackets.
Cite each document you used once, by its number in square brackets right after the sentence it supports, e.g. [1]. Do not end with a list of sources: the screen lists them.
Be short: a few sentences or a short list. Use the same words as the documents.
Use a calm, friendly tone, even when a document is written as a rule or an order: say what happens and what the user can do, never "must".
If the documents do not answer the question, reply with exactly NO_ANSWER and nothing else.
Answer in the language named on the Answer in line, even when the documents or the question use another language.`
    },
    {
      class: 'Int',
      name: 'maxTokens',
      value: 1024
    },
    {
      class: 'Boolean',
      name: 'requireRetrievedContext',
      documentation: `True when an answer needs retrieved context: if the search finds no chunk
        to add to the prompt, e.g. "What is the capital of France?" asked of a product's docs,
        ask returns no answer and makes no model call. Set it when the model must not answer
        from its own knowledge. False sends that question to the model on its own, with no
        documents and no sources.`
    }
  ],

  methods: [
    {
      name: 'options',
      documentation: 'The options of the model call; an app overrides it to read its prompt from configuration.',
      type: 'foam.ai.llm.LLMOptions',
      args: 'X x',
      javaCode: `
        LLMOptions o = new LLMOptions();
        o.setSystemPrompt(getSystemPrompt());
        o.setMaxTokens(getMaxTokens());
        return o;
      `
    },
    {
      name: 'answerLanguage',
      documentation: `The language to answer in, by name: French for locale fr or fr-CA. The answer
        follows the user's screens, not the language of the documents it quotes. English when unset.`,
      type: 'String',
      args: 'String locale',
      javaCode: `
        String name = Locale.forLanguageTag(SafetyUtil.isEmpty(locale) ? "en" : locale).getDisplayLanguage(Locale.ENGLISH);
        return SafetyUtil.isEmpty(name) ? "English" : name;
      `
    },
    {
      name: 'ask',
      javaCode: `
        String q = question == null ? "" : question.trim();
        if ( q.isEmpty() ) throw new IllegalArgumentException("A question is required");
        if ( q.length() > getMaxQuestionChars() ) q = q.substring(0, getMaxQuestionChars());

        // an empty key would reach the rows with no source record, which no access check covers
        String[] keys = Arrays.stream(daoKeys == null ? new String[0] : daoKeys)
          .filter(k -> ! SafetyUtil.isEmpty(k)).toArray(String[]::new);
        if ( keys.length == 0 ) return new RAGAnswer();

        VectorEmbedding qv = ((EmbeddingService) getX().get("embeddingService")).embed(x, q);
        // only chunks of records the caller can read: the nearest unreadable ones are passed over
        List chunks = ((ArraySink) ((DAO) getX().get("vectorStoreDAO")).inX(x)
          .where(MLang.AND(
            MLang.IN(VectorEmbedding.DAO_KEY, keys),
            MLang.EQ(VectorEmbedding.EMBEDDING_MODEL, qv.getEmbeddingModel()),
            new ReadableSourcePredicate.Builder(x).build()))
          .orderBy(new CosineComparator.Builder(x).setQueryVector(qv.getVector()).setEmbeddingModel(qv.getEmbeddingModel()).build())
          .limit(getRetrievalLimit())
          .select(new ArraySink())).getArray();

        StringBuilder            docs    = new StringBuilder();
        // the records the model is given, numbered from 1 in the order of their nearest chunk
        Map<String, RAGSource>   given   = new LinkedHashMap<>();
        List<RAGSource>          numbered = new ArrayList<>();
        for ( Object o : chunks ) {
          VectorEmbedding c = (VectorEmbedding) o;
          // nearest first, so the first chunk under minScore ends the useful ones
          if ( c.getSearchScore() < getMinScore() ) break;
          if ( docs.length() > 0 && docs.length() + c.getText().length() > getContextChars() ) break;
          String key = c.getDaoKey() + ":" + c.getSourceId();
          if ( ! given.containsKey(key) ) {
            RAGSource s = new RAGSource();
            s.setDaoKey(c.getDaoKey());
            s.setSourceId(c.getSourceId());
            given.put(key, s);
            numbered.add(s);
          }
          int n = numbered.indexOf(given.get(key)) + 1;
          docs.append('[').append(n).append("]\\n").append(c.getText()).append("\\n\\n");
        }

        RAGAnswer answer = new RAGAnswer();
        if ( given.isEmpty() ) {
          if ( getRequireRetrievedContext() ) return answer;
          // no system prompt: it asks for an answer from the documents only, and there are none,
          // so the model would always reply NO_ANSWER
          LLMOptions bare = options(x);
          bare.setSystemPrompt("");
          CompletionRequest plain = new CompletionRequest();
          plain.setOptions(bare);
          plain.setPrompt("Answer in: " + answerLanguage(locale) + "\\nQuestion: " + q);
          LLMResponse r = ((LLMService) getX().get("llmService")).complete(x, plain);
          String t = r.getContent() == null ? "" : r.getContent().trim();
          answer.setAnswered(! t.isEmpty());
          answer.setAnswer(t);
          return answer;
        }

        CompletionRequest req = new CompletionRequest();
        req.setOptions(options(x));
        req.setPrompt("Documents:\\n\\n" + docs + "Answer in: " + answerLanguage(locale) + "\\nQuestion: " + q);
        LLMResponse reply = ((LLMService) getX().get("llmService")).complete(x, req);
        String text = reply.getContent() == null ? "" : reply.getContent().trim();
        // startsWith: a model can end the reply with a full stop or add a line after it
        if ( text.isEmpty() || text.startsWith(NO_ANSWER) ) {
          // no answer, but the closest docs the user can open are still worth a look
          answer.setSources(given.values().stream().limit(3).toArray(RAGSource[]::new));
          return answer;
        }

        // the documents the answer names; all it was given when it names none
        List<RAGSource> named = new ArrayList<>();
        for ( int i = 0 ; i < numbered.size() ; i++ ) {
          if ( text.contains("[" + ( i + 1 ) + "]") ) named.add(numbered.get(i));
        }
        answer.setAnswered(true);
        answer.setAnswer(text);
        answer.setSources((named.isEmpty() ? new ArrayList<>(given.values()) : named).toArray(new RAGSource[0]));
        return answer;
      `
    }
  ]
});
