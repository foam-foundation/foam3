/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

package foam.ai.vector;

import foam.mlang.Expr;
import foam.mlang.predicate.Predicate;
import foam.util.SafetyUtil;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.concurrent.locks.ReentrantReadWriteLock;

/**
 * The in-memory search store behind VectorStoreDAO.
 *
 * Rows are grouped by embedding model and dimension count, because vectors of
 * different models can never be compared, and optionally by a partition value
 * (see {@link #partitionOf}), so a search can scan one tenant's rows without
 * touching the others. Each group packs its vectors with this index's
 * Quantizer, and a search scores the packed bytes directly with
 * {@link Quantizer#dot}, so it allocates nothing per row.
 *
 * A group keeps its rows in blocks of a bounded size instead of one array: a
 * group can grow past the size of a Java array, growing never copies the rows
 * already stored, and a block that empties is released. Every block but the
 * last is full, and the last one starts small, so a group of ten rows is small.
 *
 * Vectors are normalised to unit length here, once, before any quantizer sees
 * them, so a score is a cosine similarity whatever the precision.
 *
 * A journaled row is decoded by its vectorFormat with {@link #format}: the
 * quantizer this index is configured with, then the built-ins (Quantizers). A row
 * journaled in one format and indexed in another, after the configuration
 * changed, is decoded and re-encoded on load.
 *
 * Search is an exact, single-threaded scan of every row in the chosen groups,
 * with the caller's predicate checked before each score.
 */
public class VectorIndex {

  /** One search result: the stored row and its cosine similarity to the query. */
  public static final class Hit {
    public final VectorEmbedding row;
    public final float           score;

    Hit(VectorEmbedding row, float score) {
      this.row   = row;
      this.score = score;
    }
  }

  /**
   * Worst first: a lower score, then a larger id. A heap of this order drops the worst
   * hit, and equal scores break the same way whatever k is, so pages of tied rows (the
   * same chunk embedded twice) neither repeat nor skip a row.
   */
  static final Comparator<Hit> BY_SCORE = (a, b) -> {
    int c = Float.compare(a.score, b.score);
    return c != 0 ? c : b.row.getId().compareTo(a.row.getId());
  };

  /** Smallest block, and the size a group's first block starts at. */
  static final int MIN_BLOCK_ROWS = 16;

  /** Default block size: the bytes of vectors one block holds. */
  public static final int DEFAULT_BLOCK_BYTES = 1 << 20;

  /** The packed vectors and rows of one slice of a group; arrays grow up to its blockRows. */
  static final class Block {
    byte[]            data;
    VectorEmbedding[] rows;

    Block(int rowBytes) {
      data = new byte[MIN_BLOCK_ROWS * rowBytes];
      rows = new VectorEmbedding[MIN_BLOCK_ROWS];
    }
  }

  /**
   * All vectors of one model, dimension count and partition, packed by one
   * Quantizer. Slot i lives in block i >>> shift at offset i & (blockRows - 1).
   * Every block but the last holds blockRows rows.
   */
  static final class Group {
    final Quantizer   quantizer;
    final int         dims;
    final int         rowBytes;
    final int         blockRows;
    final int         shift;
    final String      bucketKey;
    final String      partition;
    final List<Block> blocks = new ArrayList<>();
    int               size;

    Group(String bucketKey, String partition, Quantizer quantizer, int dims, int blockBytes) {
      this.bucketKey = bucketKey;
      this.partition = partition;
      this.quantizer = quantizer;
      this.dims      = dims;
      this.rowBytes  = quantizer.encodedSize(dims);

      // Rows per block: about blockBytes of vectors, rounded up to a power of two so a slot
      // maps to its block with a shift. Rounded down again when that many rows would not fit
      // one Java array.
      int rows  = Math.max(MIN_BLOCK_ROWS, Math.min(1 << 20, blockBytes / rowBytes));
      int shift = 32 - Integer.numberOfLeadingZeros(rows - 1);
      if ( (long) (1 << shift) * rowBytes > Integer.MAX_VALUE ) shift--;
      this.shift     = shift;
      this.blockRows = 1 << shift;
    }

    /** Store a row's bytes at a slot: an existing one, or the next free one (slot == size). */
    void write(int slot, VectorEmbedding row, byte[] encoded) {
      int b = slot >>> shift;
      int o = slot & (blockRows - 1);
      if ( b == blocks.size() ) blocks.add(new Block(rowBytes));
      Block block = blocks.get(b);
      if ( o >= block.rows.length ) {
        int cap    = Math.min(blockRows, block.rows.length * 2);
        block.data = Arrays.copyOf(block.data, cap * rowBytes);
        block.rows = Arrays.copyOf(block.rows, cap);
      }
      System.arraycopy(encoded, 0, block.data, o * rowBytes, rowBytes);
      block.rows[o] = row;
    }

    /**
     * Remove a slot by moving the last row into it; returns the moved row, or null.
     * A last block left with no rows is released.
     */
    VectorEmbedding removeAt(int slot) {
      int             last      = --size;
      Block           lastBlock = blocks.get(last >>> shift);
      int             lastRow   = last & (blockRows - 1);
      VectorEmbedding moved     = null;
      if ( slot != last ) {
        Block block = blocks.get(slot >>> shift);
        int   o     = slot & (blockRows - 1);
        System.arraycopy(lastBlock.data, lastRow * rowBytes, block.data, o * rowBytes, rowBytes);
        block.rows[o] = moved = lastBlock.rows[lastRow];
      }
      lastBlock.rows[lastRow] = null;
      if ( lastRow == 0 ) blocks.remove(blocks.size() - 1);
      return moved;
    }
  }

  /** The groups of one model and dimension count, one per partition value. */
  static final class Bucket {
    final int                dims;
    final Map<String, Group> byPartition = new HashMap<>();

    Bucket(int dims) {
      this.dims = dims;
    }
  }

  /** Where a row's vector lives, so an update or remove finds it without a scan. */
  static final class Slot {
    final Group group;
    int         index;

    Slot(Group group, int index) {
      this.group = group;
      this.index = index;
    }
  }

  /** A row's vector checked, normalised and encoded for its group; see {@link #pack}. */
  public static final class Packed {
    public final String    model;
    public final int       dims;
    public final Quantizer quantizer;
    public final byte[]    bytes;
    /** True when bytes differ from the row's vectorData: the row must be rewritten. */
    public final boolean   changed;

    Packed(String model, int dims, Quantizer quantizer, byte[] bytes, boolean changed) {
      this.model     = model;
      this.dims      = dims;
      this.quantizer = quantizer;
      this.bytes     = bytes;
      this.changed   = changed;
    }
  }

  protected final Quantizer               quantizer_;
  protected final Expr                   partitionProperty_;
  protected final int                    blockBytes_;

  // One read/write lock for the whole store: writes wait for in-flight searches.
  // Per-group copy-on-write would let writes overlap long scans if that is ever needed.
  protected final ReentrantReadWriteLock lock_    = new ReentrantReadWriteLock();
  protected final Map<String, Bucket>    buckets_ = new HashMap<>();
  protected final Map<String, Slot>      slots_   = new HashMap<>();
  protected volatile boolean             loaded_  = false;

  /**
   * quantizer packs every row. partitionProperty, when not null, splits every
   * model's vectors by that property's value (see {@link #partitionOf}).
   * blockBytes is the bytes of vectors one block holds, about.
   */
  public VectorIndex(Quantizer quantizer, Expr partitionProperty, int blockBytes) {
    quantizer_         = quantizer;
    partitionProperty_ = partitionProperty;
    blockBytes_        = blockBytes > 0 ? blockBytes : DEFAULT_BLOCK_BYTES;
  }

  public boolean isLoaded() { return loaded_; }
  public void setLoaded(boolean loaded) { loaded_ = loaded; }

  /** The Quantizer that reads a vectorFormat in this index, or null if it is unknown here. */
  public Quantizer format(String format) {
    return quantizer_.formatId().equals(format) ? quantizer_ : Quantizers.builtIn(format);
  }

  /**
   * A row's vector, checked and encoded the way its group stores it: the one
   * place a vector is validated. Returns null when the row has no vector. Throws
   * IllegalArgumentException when the vector cannot be used: an unknown format,
   * bytes that are not base64 or not a whole number of dimensions, NaN or
   * infinity, or a zero vector.
   *
   * Packed bytes already in the group's format and within 1% of unit length are kept
   * as they are, so a lossy format is never quantized twice (a quantized unit vector
   * drifts a little from length 1); anything else is normalised and re-encoded.
   */
  public Packed pack(VectorEmbedding row) {
    float[]   unit;
    byte[]    stored = null;
    Quantizer from   = null;
    if ( row.getVector() != null && row.getVector().length > 0 ) {
      unit = row.getVector();
    } else if ( SafetyUtil.isEmpty(row.getVectorData()) ) {
      return null;
    } else {
      from = format(row.getVectorFormat());
      if ( from == null )
        throw new IllegalArgumentException("unknown vector format " + row.getVectorFormat());
      stored = Base64.getDecoder().decode(row.getVectorData());
      try {
        unit = from.decode(stored);
      } catch (RuntimeException e) {
        // A custom Quantizer may throw on bytes it cannot read: that row is bad, not the store.
        throw new IllegalArgumentException(
          "vector bytes cannot be decoded as " + from.formatId(), e);
      }
      if ( unit.length == 0 || stored.length != from.encodedSize(unit.length) )
        throw new IllegalArgumentException(
          "vector bytes are not a whole number of " + from.formatId() + " dimensions");
    }
    if ( ! isFinite(unit) ) throw new IllegalArgumentException("vector contains NaN or infinity");
    double norm = 0;
    for ( float f : unit ) norm += (double) f * f;
    if ( norm == 0 ) throw new IllegalArgumentException("vector is all zeros");

    int       dims = unit.length;
    Quantizer to   = quantizer_;
    boolean   keep = from != null && from.formatId().equals(to.formatId())
      && Math.abs(Math.sqrt(norm) - 1) < 1e-2;
    byte[]    bytes = keep ? stored : to.encode(normalized(unit));
    return new Packed(row.getEmbeddingModel(), dims, to, bytes, ! keep);
  }

  /** True when every component is a real number; NaN or infinity would poison every score. */
  public static boolean isFinite(float[] v) {
    if ( v == null ) return true;
    for ( float f : v ) if ( ! Float.isFinite(f) ) return false;
    return true;
  }

  /** v scaled to unit length; a zero or non-finite vector becomes all zeros, which scores 0. */
  public static float[] normalized(float[] v) {
    double norm = 0;
    for ( float f : v ) norm += (double) f * f;
    norm = Math.sqrt(norm);
    float[] u = new float[v.length];
    if ( norm == 0 || ! Double.isFinite(norm) ) return u;
    for ( int i = 0 ; i < v.length ; i++ ) u[i] = (float) (v[i] / norm);
    return u;
  }

  /**
   * The partition a row belongs to: the string form of the partition property's
   * value, as PartitionedDAO names its partitions, or "" when the index is not
   * partitioned.
   */
  public String partitionOf(VectorEmbedding row) {
    return partitionProperty_ == null ? "" : String.valueOf(partitionProperty_.f(row));
  }

  static String key(String model, int dims) {
    return (model == null ? "" : model) + '\u0000' + dims;
  }

  // ── writes ─────────────────────────────────────────────────────────────────

  /**
   * Add or replace a row. A row with no vector is removed from the store.
   * Throws IllegalArgumentException when its vector cannot be used (see {@link #pack}),
   * and whatever a custom Quantizer or the partition property throws on it; the caller
   * that loads many rows decides what one bad row costs.
   */
  public void put(VectorEmbedding row) {
    put(row, pack(row));
  }

  /** Add or replace a row whose vector {@link #pack} already produced; null removes it. */
  public void put(VectorEmbedding row, Packed packed) {
    if ( packed == null ) {
      remove(row.getId());
      return;
    }
    // The row is the one the delegate stored, which may differ from the one sent in (a rule or
    // decorator below can change the partition property), so the partition is read from it.
    String bucketKey = key(packed.model, packed.dims);
    String partition = partitionOf(row);
    lock_.writeLock().lock();
    try {
      Slot   slot   = slots_.get(row.getId());
      Bucket bucket = buckets_.get(bucketKey);
      Group  target = bucket == null ? null : bucket.byPartition.get(partition);
      if ( slot != null && slot.group == target ) {
        target.write(slot.index, row, packed.bytes);
        return;
      }
      // A changed model, dimension count or partition moves the row to another group.
      if ( slot != null ) removeLocked(row.getId());

      bucket = buckets_.computeIfAbsent(bucketKey, k -> new Bucket(packed.dims));
      Group group = bucket.byPartition.get(partition);
      if ( group == null ) {
        group = new Group(bucketKey, partition, packed.quantizer, packed.dims, blockBytes_);
        bucket.byPartition.put(partition, group);
      }
      if ( group.size == Integer.MAX_VALUE )
        throw new IllegalStateException(
          "VectorIndex group full: " + group.size + " rows of " + group.dims + " dims");
      int index = group.size;
      group.write(index, row, packed.bytes);
      group.size++;
      slots_.put(row.getId(), new Slot(group, index));
    } finally {
      lock_.writeLock().unlock();
    }
  }

  public void remove(String id) {
    lock_.writeLock().lock();
    try {
      removeLocked(id);
    } finally {
      lock_.writeLock().unlock();
    }
  }

  protected void removeLocked(String id) {
    Slot slot = slots_.remove(id);
    if ( slot == null ) return;
    Group           group = slot.group;
    VectorEmbedding moved = group.removeAt(slot.index);
    if ( moved != null ) slots_.get(moved.getId()).index = slot.index;
    if ( group.size == 0 ) {
      Bucket bucket = buckets_.get(group.bucketKey);
      bucket.byPartition.remove(group.partition);
      if ( bucket.byPartition.isEmpty() ) buckets_.remove(group.bucketKey);
    }
  }

  public void clear() {
    lock_.writeLock().lock();
    try {
      buckets_.clear();
      slots_.clear();
      loaded_ = false;
    } finally {
      lock_.writeLock().unlock();
    }
  }

  public int size() {
    lock_.readLock().lock();
    try {
      return slots_.size();
    } finally {
      lock_.readLock().unlock();
    }
  }

  /** Number of groups (one per model, dimension count and partition holding rows). */
  public int groupCount() {
    lock_.readLock().lock();
    try {
      int n = 0;
      for ( Bucket b : buckets_.values() ) n += b.byPartition.size();
      return n;
    } finally {
      lock_.readLock().unlock();
    }
  }

  /** Number of blocks across all groups. */
  public int blockCount() {
    lock_.readLock().lock();
    try {
      int n = 0;
      for ( Bucket b : buckets_.values() )
        for ( Group g : b.byPartition.values() ) n += g.blocks.size();
      return n;
    } finally {
      lock_.readLock().unlock();
    }
  }

  /** Bytes reserved for vectors and row references (4 bytes each), used or not. */
  public long reservedBytes() {
    lock_.readLock().lock();
    try {
      long n = 0;
      for ( Bucket b : buckets_.values() )
        for ( Group g : b.byPartition.values() )
          for ( Block block : g.blocks ) n += block.data.length + 4L * block.rows.length;
      return n;
    } finally {
      lock_.readLock().unlock();
    }
  }

  // ── search ─────────────────────────────────────────────────────────────────

  /**
   * The k rows most similar to query, best first.
   *
   * model selects the groups to scan; when empty, every model whose dimension count
   * matches the query is scanned (the caller's predicate can still pin the model).
   * partitions selects among each model's groups by partition value, and must not
   * repeat a value; null scans every partition. A partition with no rows is skipped.
   * predicate, when not null, is checked on each row before its score is computed, so a
   * filter on a few documents scores only their rows. It runs on every row in scope, under
   * the read lock that writes wait on: keep it cheap and dependent on the row alone. A check
   * that reads other records belongs before the search (the ids it allows) or in the
   * delegate, which VectorStoreDAO asks for each hit.
   *
   * minScore is the lowest score a row needs. A finite minScore scores each row first and
   * leaves out a row below it before the predicate sees it; negative infinity keeps every row.
   */
  public List<Hit> search(float[] query, String model, String[] partitions, Predicate predicate, int k) {
    return search(query, model, partitions, predicate, Float.NEGATIVE_INFINITY, k);
  }

  public List<Hit> search(
    float[] query, String model, String[] partitions, Predicate predicate, float minScore, int k) {
    List<Hit> result = new ArrayList<>();
    if ( query == null || query.length == 0 || k <= 0 ) return result;
    if ( ! isFinite(query) )
      throw new IllegalArgumentException("query vector contains NaN or infinity");
    float[] q = normalized(query);

    lock_.readLock().lock();
    try {
      // k can be the whole store when a caller sets no limit; the heap grows on demand.
      PriorityQueue<Hit> best =
        new PriorityQueue<>(Math.min(k, Math.min(slots_.size(), 1024)) + 1, BY_SCORE);
      if ( ! SafetyUtil.isEmpty(model) ) {
        scanBucket(buckets_.get(key(model, q.length)), q, partitions, predicate, minScore, k, best);
      } else {
        for ( Bucket bucket : buckets_.values() )
          if ( bucket.dims == q.length ) scanBucket(bucket, q, partitions, predicate, minScore, k, best);
      }
      result.addAll(best);
    } finally {
      lock_.readLock().unlock();
    }

    result.sort(BY_SCORE.reversed());
    return result;
  }

  protected void scanBucket(
    Bucket bucket, float[] q, String[] partitions, Predicate predicate, float minScore, int k,
    PriorityQueue<Hit> best) {
    if ( bucket == null ) return;
    if ( partitions == null ) {
      for ( Group group : bucket.byPartition.values() ) scan(group, q, predicate, minScore, k, best);
      return;
    }
    for ( String partition : partitions ) {
      Group group = bucket.byPartition.get(partition);
      if ( group != null ) scan(group, q, predicate, minScore, k, best);
    }
  }

  protected void scan(
    Group group, float[] q, Predicate predicate, float minScore, int k, PriorityQueue<Hit> best) {
    boolean floor = minScore != Float.NEGATIVE_INFINITY;
    int remaining = group.size;
    for ( Block block : group.blocks ) {
      int n = Math.min(remaining, group.blockRows);
      remaining -= n;
      for ( int i = 0 ; i < n ; i++ ) {
        VectorEmbedding row = block.rows[i];
        // With a floor, score first: a row below it never reaches the predicate. A NaN score
        // is not below anything, so it is kept.
        float s = floor ? group.quantizer.dot(q, block.data, i * group.rowBytes) : 0f;
        if ( floor && s < minScore ) continue;
        if ( predicate != null && ! predicate.f(row) ) continue;
        if ( ! floor ) s = group.quantizer.dot(q, block.data, i * group.rowBytes);

        // A Hit is only allocated for rows that make the current top k.
        if ( best.size() < k ) {
          best.add(new Hit(row, s));
        } else {
          Hit worst = best.peek();
          boolean better = s > worst.score
            || s == worst.score && row.getId().compareTo(worst.row.getId()) < 0;
          if ( better ) {
            best.poll();
            best.add(new Hit(row, s));
          }
        }
      }
    }
  }
}
