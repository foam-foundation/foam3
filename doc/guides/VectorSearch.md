<!-- cspell:ignore searchScore spid vectorizing HNSW FAISS hnswlib pgvector Qdrant Milvus thresholded nomic journaled Ollama Xenova Chunker kNN BM25 IVF daoKey sourceId embeddingModel storageTransient CosineComparator vectorData vectorFormat VectorIndex Quantizer Int8Quantizer Fp16Quantizer Float32Quantizer ragService minScore daoKeys openIndexed createMenu blockBytes partitionProperty AllPartitions PartitionedDAO -->
<flow name="VectorSearch" category="DOC/GUIDE" spid="foam" description="Covers vector search and similarity search in FOAM: embeddings, kNN, scoring, VectorEmbedding model, EmbeddingService interface, provider pattern, VectorStoreDAO, VectorIndex, Quantizer, and CosineComparator." keywords="vector,search,similarity,embedding,knn,cosine,rag,VectorStoreDAO,VectorIndex,EmbeddingService,knowledge"/>

# Vector Search: From Content to Scored Results

> **New to FOAM?** Start with the [FOAM Tutorial](../tutorials/foam-tutorial.md) or the [Introduction for Developers](Intro.md).  
> **Builds on:** [FOAM models](../fbe/models.md) · [DAOs](../fbe/dao.md) · [NanoServices](NanoServices.md) · [Credential Management](CredentialManagement.md)  
> **Opens up:** [LLM Services](LLM.md) · [Dataset Generation](DatasetGeneration.md)  
> You can follow this guide without reading those first — if something in the Builds On list is unfamiliar, follow the link before continuing.

Vector search finds items by meaning rather than exact wording. Content and queries are converted into numeric vectors (embeddings), and results are ranked by how close their vectors sit to the query's vector. The process has four stages: vectorizing the content, vectorizing the query, running a kNN (k-nearest neighbors) search, and scoring the results.

## 1. Vectorizing the Content

The first step is to turn every piece of searchable content into an embedding. An embedding model, typically a transformer trained so that semantically similar text lands near each other, reads the text and outputs a fixed-length list of numbers, often somewhere between 384 and 3,072 dimensions. "Kittens love yarn" and "cats enjoy playing with string" end up close together even though they share almost no words.

Before embedding, long documents are usually split into chunks of a few hundred tokens, often with some overlap between neighboring chunks. Chunking matters because a single vector for a 50-page document blurs many topics together, while chunk-level vectors let the search pinpoint the passage that actually answers the question. Each chunk keeps a reference back to its source document and any useful metadata such as title, date, or category.

Vectors are commonly normalized to unit length at this stage. This simplifies scoring later, because on unit vectors the dot product equals cosine similarity.

The resulting vectors are stored in an index, which can be anything from an in-memory array to a dedicated vector database. This stage happens ahead of time and is repeated only when content is added or changed.

## 2. Vectorizing the Query

At search time, the user's query goes through the same embedding model used for the content. This is essential: each model defines its own vector space, and vectors from different models are not comparable. The query is normalized the same way as the content, producing a single query vector.

Some models are trained asymmetrically and expect a prefix or instruction to distinguish queries from documents (for example, marking one input as a "query" and the other as a "passage"). When a model works this way, following its convention noticeably improves results.

## 3. Executing the kNN Search

With a query vector in hand, the system looks for the k stored vectors closest to it.

**Exact (brute-force) kNN** compares the query against every vector in the index and keeps the top k. It always returns the true nearest neighbors, but its cost grows linearly with the collection size. It works well up to tens of thousands of vectors, and remains useful as a ground truth for evaluating faster methods.

**Approximate nearest neighbor (ANN)** search trades a small amount of accuracy for large speed gains on big collections. Common index structures include HNSW, a layered graph that is navigated greedily toward the query's neighborhood; IVF, which clusters vectors and searches only the clusters nearest the query; and product quantization, which compresses vectors to cut memory use. These indexes expose tuning knobs that balance recall against latency. Libraries such as FAISS and hnswlib, and databases such as pgvector, Qdrant, Milvus, Elasticsearch, and OpenSearch, provide them out of the box.

Searches are often combined with metadata filters, for example restricting results to a certain date range or document type. Filtering can be applied before the vector search (pre-filtering) or after it (post-filtering); pre-filtering is more precise, while post-filtering can return fewer than k results if many candidates are filtered out.

## 4. Scoring the Results

Each candidate receives a similarity or distance score relative to the query:

| Metric | Range | Better when | Notes |
|---|---|---|---|
| Cosine similarity | -1 to 1 | Higher | Measures the angle between vectors; the most common choice for text |
| Dot product | Unbounded | Higher | Equals cosine similarity on normalized vectors |
| Euclidean (L2) distance | 0 to ∞ | Lower | Gives the same ranking as cosine on normalized vectors |

The metric should match what the embedding model was trained with, which is usually stated in its documentation.

Results are returned sorted by score. Raw scores are relative rather than absolute, so a cosine of 0.5 may be a strong match for one model and a weak one for another. In practice, teams set a minimum score threshold, tuned on real queries, to drop weak matches instead of always returning k items.

Scoring can be refined further. **Hybrid search** blends vector similarity with keyword scores such as BM25, which helps with exact terms like product codes and names that embeddings can miss; the two ranked lists are often merged with reciprocal rank fusion. **Re-ranking** passes the top candidates to a cross-encoder model that reads the query and each result together, producing more accurate scores at higher cost, which is why it is applied only to a short list.

## 5. Retrieval-Augmented Generation (RAG)

Retrieval-augmented generation feeds the results of similarity search to a large language model (LLM) as context for writing an answer. An LLM on its own knows only what it saw in training, which has a cutoff date, excludes private documents, and can lead to invented answers. RAG fixes this by retrieving relevant material at question time, like an open-book exam.

The flow reuses everything above. Documents are chunked, embedded, and indexed ahead of time. At question time, the query is embedded and a kNN search returns the top-scoring chunks. Those chunks are inserted into the LLM's prompt with instructions to answer from them and cite sources, and the model generates a grounded answer.

Because the model can only use what retrieval gives it, the search layer largely determines answer quality. If the relevant chunk isn't retrieved, no model can recover it; irrelevant chunks dilute the context and can mislead the model; and k now means how much context the model receives, bounded by context window, cost, and latency. Low top scores can also signal the system to decline rather than guess. Common refinements include rewriting the query before embedding it, running several query variants and merging results, and letting the model search iteratively. RAG systems are best evaluated in two parts: whether retrieval surfaced the right chunks, and whether the answer stayed faithful to them.

## In a Nutshell

Content is chunked, embedded, and indexed ahead of time. At query time, the query is embedded with the same model, the index returns the nearest vectors through exact or approximate kNN, and the candidates are scored, thresholded, and optionally blended with keyword signals or re-ranked before being returned to the user. RAG extends this pipeline by passing the top results to an LLM as context, so the quality of the similarity search directly determines the quality of the generated answer.

## Similarity Search in FOAM

FOAM's vector search support is built around three layered abstractions: a data model for embeddings, a service interface for producing them, and a DAO that indexes and searches them.

### VectorEmbedding

`foam.ai.vector.VectorEmbedding` is the unit of storage. It supports two modes: embedding a raw text chunk, or embedding an existing DAO record by reference.

| Property | Type | Purpose |
|---|---|---|
| `id` | String | Unique identifier (e.g. `"flowName:chunkIndex"`) |
| `text` | String | The original text that was embedded. Omit for DAO-record embeddings. |
| `daoKey` | String | DAO key of the source record (e.g. `"alpacaSampleDAO"`). Empty for text-chunk embeddings. |
| `sourceId` | String | Where the chunk came from: doc path, class id, flow name, or DAO record primary key |
| `kind` | String | Category of source (`'flow'`, `'class'`, `'property'`, etc.) |
| `embeddingModel` | String | The model that produced the vector (e.g. `'nomic-embed-text'`) |
| `vector` | FloatArray | The embedding as floats, as the embedding service returns it. `VectorStoreDAO` normalizes it, packs it with the configured Quantizer and drops the floats before the row is journaled. |
| `vectorData` | String | The stored vector, base64: the `encode()` bytes of the Quantizer named by `vectorFormat`. For float32 that is about 5.5 KB at 1024 dims, for int8 about 1.4 KB. |
| `vectorFormat` | String | `formatId` of the Quantizer that wrote `vectorData` (`int8`, `fp16`, `f32`, or a custom id). A row is always decoded by it; empty on a row that still holds floats. |
| `searchScore` | Float | Cosine similarity to the query vector, populated at search time. Comes from `foam.dao.search.SearchScoreAware`; `storageTransient: true`, never journaled. |

**Text-chunk mode** (the original pattern): set `text` and leave `daoKey` empty. `sourceId` identifies the source document and `kind` classifies it.

**DAO-record mode**: set `daoKey` to the DAO's context key and `sourceId` to the record's primary key. `text` may be empty. `toSummary()` returns `"daoKey:sourceId"` in this mode and `"kind:sourceId"` otherwise. This lets any DAO — training samples, issues, users — be searched by semantic similarity without maintaining a separate text index.

The `embeddingModel` field is important: vectors from different models live in incompatible spaces and cannot be compared. The index keeps each model's vectors (and each dimension count) in a separate group, and a search scans only the group that matches its query, so one store can hold vectors from several models side by side.

### EmbeddingService

`foam.ai.vector.EmbeddingService` is a FOAM interface that decouples calling code from any particular embedding backend:

```javascript
embed(x, text)      // → VectorEmbedding
embedAll(x, texts)  // → VectorEmbedding[]
```

The interface is declared with `skeleton: true` and `client: true`, so FOAM generates the server-side skeleton and client-side proxy automatically. An `EmbeddingService` can be called identically from JavaScript or Java, in-process or over the network.

### Providers

Because the interface is the only contract, the embedding backend is a configuration choice rather than a code dependency. Different providers can be registered in context and swapped without changing any calling code:

| Provider | Where it runs | Notes |
|---|---|---|
| `foam.ai.vector.provider.TransformersEmbeddingService` | Browser (WebAssembly) | Loads a sentence-transformer via [Transformers.js](https://huggingface.co/docs/transformers.js); no server required |
| *(server-side providers)* | Java server | Can call OpenAI, Ollama, Cohere, or any HTTP embedding API |

`TransformersEmbeddingService` defaults to `Xenova/all-MiniLM-L6-v2` (384 dimensions). The model name is a property — pointing it at a larger or domain-specific model requires only a configuration change, not a code change.

### Chunking

Before embedding, long documents are split into chunks. `MarkdownChunkParser` splits at heading boundaries (`maxDepth: 2` means each `##` section becomes one chunk). `ClientMarkdownChunkerService` wraps it, strips inline markup, and splits oversized sections on paragraph breaks to stay within the model's token limit.

### VectorStoreDAO and Search

`foam.ai.vector.VectorStoreDAO` is a `ProxyDAO` decorator that adds an in-memory `VectorIndex` over any backing DAO of `VectorEmbedding`s. Vectors are normalized to unit length once, then packed by a `Quantizer`, so a score is a cosine similarity whatever the precision; each Quantizer scores its own bytes directly (`dot`), so a search allocates nothing per row.

Storage is configured with the store's `quantizer` (`Float32Quantizer`, the precision the embedding service returned, unless set; the framework does not pick a lossy format, each app or deployment does, for example `Int8Quantizer`, one byte per dimension plus a per-vector scale). `Float32Quantizer`, `Fp16Quantizer` and `Int8Quantizer` are built in (`Quantizers`), and a custom `Quantizer` is plugged in by setting it as the store's `quantizer`. Every row names its format in `vectorFormat`, so changing the configuration never misreads rows already journaled: they are decoded by their own format, re-encoded into the index's format on load, and rewritten in the configured format on their next put. Rows that still hold float vectors load too.

A lossy format such as int8 trades a little ranking accuracy for memory; an app that needs the exact order keeps float32. The index loads from the delegate on the first search and is then updated row by row on `put` and `remove`, so those never trigger a rebuild; `removeAll` clears it and the next search reloads it. A put is rejected when its vector holds NaN or infinity, is all zeros, or has stored bytes that cannot be read (an unknown format, not base64, or not a whole number of dimensions); a query holding NaN or infinity is rejected too.

The journal change is one-way. Rows written by this version hold only `vectorData`, and an older `VectorStoreDAO` cannot read them, so rolling back the code means re-embedding the affected rows from their source text.

Search uses `foam.ai.vector.CosineComparator` as a standard `DAO.orderBy` comparator:

```javascript
var sink = await vectorStoreDAO
  .where(EQ(VectorEmbedding.KIND, 'flow'))              // optional filter, checked before scoring
  .orderBy(CosineComparator.create({
    queryVector:    queryEmbedding.vector,
    embeddingModel: queryEmbedding.embeddingModel       // scan only this model's vectors
  }))
  .limit(10)
  .select();

// Each result has .searchScore populated (cosine similarity, -1 to 1)
sink.array.forEach(e => console.log(e.searchScore.toFixed(3), e.sourceId));
```

The search is an exact, single-threaded scan of every row in the model's group (no approximate index). The `.where()` predicate is checked on each row before its score is computed, so a filter on a few documents scores only their rows and still returns a full result list. The predicate runs on every row in scope while writes wait, so keep it cheap and dependent on the row alone: resolve what a user may read before the search and pass it as an `IN` on the row's properties, or leave the check to the delegate, which `VectorStoreDAO` asks for each hit. Without `embeddingModel`, every group whose dimension count matches the query is scanned. `VectorStoreDAO.select_` intercepts only when the caller uses `orderBy(CosineComparator)`; all other queries fall through to the delegate unchanged.

Each hit is read back through the delegate in the caller's context, so a row an authorizing decorator below `VectorStoreDAO` hides is never returned; the scan is repeated deeper until the page is full. Each returned `VectorEmbedding` is a clone with its `searchScore` property (from `SearchScoreAware`) set to the cosine similarity against the query vector. Because `searchScore` is `storageTransient`, it is never written back to the journal, so it exists only in memory for the duration of the result.

A minimum-score threshold is easy to apply after the fact:

```javascript
var results = sink.array.filter(e => e.searchScore >= 0.75);
```

#### Blocks and partitions

The index keeps each group's vectors (one group per model and dimension count) in blocks of about 1 MiB (`blockBytes`), not in one array. A group can therefore grow past the size of a Java array, growing never copies the rows in earlier blocks, and a block that empties is released, so a group cut down by deletes gives its memory back. Each new block starts at 16 rows and doubles up to the block size, so a small group stays small.

Partitioning is optional. A store without `partitionProperty` keeps one group per model, and a search names no partition. To partition a store, set `partitionProperty` to a property of the row, for example a tenant id, and the index keeps each value's vectors in their own group. A similarity search must then name its partition in the filter, the way a `PartitionedDAO` query must: `EQ` or `IN` on that property (also inside an `AND`), or `AllPartitions` on it to visit every partition (`AllPartitions` beside an `EQ` still visits every partition, and the `EQ` then filters rows). A search that names none is rejected with `UnsupportedOperationException` before the index loads, so a forgotten tenant filter becomes an error. An `IN` with no values finds nothing. `OR` and `NOT` of partition values name no partition and are rejected. A row is filed under the partition value the delegate stored. Only the named partitions are scanned, and an `IN` over several returns one ranking across them. Searches that do not order by `CosineComparator`, and puts and removes, never need a partition. `quantizer`, `blockBytes` and `partitionProperty` are read when the index is built, so set them before the first search. Partitioning does not reduce memory: every partition is loaded on the first search. It is also not an access check: the filter names which partition to scan, and nothing here decides who may read it. A caller that can write the filter can name any partition, or `AllPartitions`, so the service that builds the filter must do that on the server, from a partition the caller is allowed to read, and must never take the filter from a client.

```java
DAO store = new VectorStoreDAO.Builder(x)
  .setDelegate(dao)
  .setPartitionProperty(VectorEmbedding.KIND)   // optional: one partition per kind
  .build();

store.where(EQ(VectorEmbedding.KIND, "flow")).orderBy(cc).limit(10).select(sink);   // scans "flow" only
```

On the server, set `minScore` on the comparator instead: the scan drops every row below it before the `where()` predicate sees any row, so rows below `minScore` make no predicate call. A row scoring exactly `minScore` is kept. The default, negative infinity, keeps every row, and then the predicate is checked before each score.

```java
dao.where(predicate)
  .orderBy(new CosineComparator.Builder(x).setQueryVector(q).setMinScore(0.25f).build())
  .limit(10)
  .select(new ArraySink());
```

## Try It Live

Open the **SimilaritySearch** flow in REFLOW to index FOAM's knowledge flows and run live queries against them. The demo uses `TransformersEmbeddingService` entirely in the browser — no server required. A RAG chat view is also included that feeds the retrieved chunks to a local LLM for grounded answers.

## Answering Questions on the Server

`ragService` answers a question from the chunks in `vectorStoreDAO`, using only the records the caller can read. Call it with the DAOs to search:

```javascript
var answer = await x.ragService.ask(x, 'How do I pin a note?', [ 'noteDAO' ], 'en');
// answer.answered, answer.answer, answer.sources: [ { daoKey: 'noteDAO', sourceId: '42' } ]
```

The question is embedded, the nearest chunks are read, and `llmService` writes the answer from them and cites the records it used. `locale` is the language of the user's screens; the answer is written in it. The browser gets `ragService` only: the prompt, the search and the model call stay on the server.

**Who sees what.** A chunk names its record with `daoKey` and `sourceId`, e.g. `flowDAO` and `Getting Started`. `ReadableSourcePredicate` finds that record through the DAO of that name, in the caller's context, so the DAO's own authorization decides. A chunk of a record the caller cannot find is never sent to the model or offered as a source, and a chunk with no `daoKey` is never returned.

**Nothing close enough.** A chunk scoring under `minScore` (default 0.25 cosine) counts as not close. When none reaches it, `ask` sends the question to the model on its own, with no documents, and returns its answer with no sources. Set `requireRetrievedContext` when the model must not answer without retrieved records: then `ask` makes no model call and returns `answered: false`, so a help chat never invents an answer about the app. When the model replies that the records hold no answer, `ask` returns `answered: false` with up to 3 of the closest readable records. Change the prompt, `minScore` or `requireRetrievedContext` by setting a `ServerRAGService` subclass as the `ragService` CSpec.

**The Knowledge Base.** The SimilaritySearch flow's **Index Knowledge Flows** writes each chunk with `daoKey` `flowDAO` and the flow's name as `sourceId`, so `ask(x, question, ['flowDAO'], locale)` searches the Knowledge Base. Pick the `embeddingService` provider before indexing: `ask` reads only the chunks of the model that embeds the question, so chunks made by a browser model are not read on the server. Export `vectorStoreDAO` to ship them with a deployment.

## Adding the Ask AI Chat

`RAGChatPanel` is a chat that calls `ragService` and links the records each answer used. A menu opens it in the app's Dock, so it stays beside the page the user walks to:

```json
p({
  "class":"foam.core.menu.Menu",
  "id":"noteAsk",
  "label":"Ask AI",
  "handler":{
    "class":"foam.u2.dock.DockMenu",
    "view":{ "class":"foam.ai.llm.RAGChatPanel", "daoKeys":["noteDAO"] }
  },
  "parent":"internal"
})
```

Give the model an `openIndexed(x)` method so a source link opens the record, e.g. by pushing its detail view. Without it, the link does nothing. `Flow` has one, so a link opens the document as the Knowledge Base does.

The `knowledgeBaseAsk` menu in `src/foam/core/reflow/menus.jrl` is a working example: the Knowledge Base page points its create button at it with `createMenu`. The user needs both the menu's read permission (`menu.read.noteAsk`) and `service.ragService`. With the menu alone, the chat answers "Ask AI is not available right now. Try again later."
