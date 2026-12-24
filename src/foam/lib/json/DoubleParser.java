/**
 * @license
 * Copyright 2017 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

package foam.lib.json;

import foam.lib.parse.*;

public class DoubleParser
  implements Parser
{
  private static Parser instance__ = new DoubleParser();

  public static Parser instance() { return instance__; }

  // A long safely holds 18 decimal digits (10^18 < Long.MAX_VALUE); more overflow
  // the accumulators.
  private static final int  LONG_SAFE_DIGITS = 18;

  // A double holds every whole number up to 2^53 exactly, and every power of ten
  // used here (up to 10^18).
  private static final long DOUBLE_EXACT_MAX = 1L << 53;

  public PStream parse(PStream ps, ParserContext x) {
    if ( ! ps.valid() ) return null;

    PStream start    = ps;
    int     consumed = 0;
    boolean negative = false;
    char    c        = ps.head();

    if ( c == '-' ) {
      negative = true;
      ps = ps.tail();
      consumed++;
      if ( ! ps.valid() ) return null;
      c = ps.head();
    }

    if ( ! Character.isDigit(c) ) return null;

    // All digits, read as one whole number: 1.14 is 114, with a scale of 100.
    int  digits = 0;
    long value  = 0;
    long scale  = 1;

    // Integer part
    while ( ps.valid() ) {
      c = ps.head();
      if ( Character.isDigit(c) ) {
        value = value * 10 + (c - '0');
        digits++;
        ps = ps.tail();
        consumed++;
      } else {
        break;
      }
    }

    // Decimal part
    if ( ps.valid() && ps.head() == '.' ) {
      ps = ps.tail();
      consumed++;
      while ( ps.valid() ) {
        c = ps.head();
        if ( Character.isDigit(c) ) {
          value = value * 10 + (c - '0');
          scale *= 10;
          digits++;
          ps = ps.tail();
          consumed++;
        } else {
          break;
        }
      }
    }

    // Exponent part. Only committed when at least one exponent digit follows —
    // "1e" / "2E+" backtrack to the plain number so the Double.valueOf fallback
    // never sees a malformed literal (it would throw NumberFormatException).
    boolean hasExp = false;
    if ( ps.valid() ) {
      c = ps.head();
      if ( c == 'e' || c == 'E' ) {
        PStream beforeExp   = ps;
        int     beforeCount = consumed;
        int     expDigits   = 0;
        ps = ps.tail();
        consumed++;
        if ( ps.valid() ) {
          c = ps.head();
          if ( c == '+' || c == '-' ) {
            ps = ps.tail();
            consumed++;
          }
        }
        while ( ps.valid() ) {
          c = ps.head();
          if ( Character.isDigit(c) ) {
            expDigits++;
            ps = ps.tail();
            consumed++;
          } else {
            break;
          }
        }
        if ( expDigits > 0 ) {
          hasExp = true;
        } else {
          ps       = beforeExp;
          consumed = beforeCount;
        }
      }
    }

    // Fall back to correctly-rounded parsing when the arithmetic path can't be
    // trusted: an exponent, more digits than a long holds
    // (accumulator overflow), or a value a double cannot hold exactly. Rebuilds
    // the consumed span only on this path, so the common short-decimal case
    // stays allocation-free.
    if ( hasExp || digits > LONG_SAFE_DIGITS || value > DOUBLE_EXACT_MAX ) {
      StringBuilder sb = new StringBuilder(consumed);
      PStream       p  = start;
      for ( int i = 0 ; i < consumed ; i++ ) {
        sb.append(p.head());
        p = p.tail();
      }
      return ps.setValue(Double.valueOf(sb.toString()));
    }

    // Both sides are exact, so this one division is the only rounding. Adding a
    // rounded fraction to the whole part rounds twice: 1.14 came out one step off.
    double val = (double) value / scale;
    if ( negative ) val = -val;

    return ps.setValue(val);
  }
}
