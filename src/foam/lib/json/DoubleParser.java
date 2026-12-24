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

  // A long safely holds 18 decimal digits (10^18 < Long.MAX_VALUE). With more
  // digits, allDigits and divisor overflow.
  private static final int  LONG_SAFE_DIGITS = 18;

  // A double holds every whole number up to 2^53 exactly. It also holds every
  // divisor used here exactly (powers of ten, up to 10^18).
  private static final long MAX_EXACT_WHOLE_NUMBER = 1L << 53;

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

    // All digits are read as one whole number: 1.14 is allDigits 114, divisor 100.
    int  digitCount = 0;
    long allDigits  = 0;
    long divisor    = 1;

    // Integer part
    while ( ps.valid() ) {
      c = ps.head();
      if ( Character.isDigit(c) ) {
        allDigits = allDigits * 10 + (c - '0');
        digitCount++;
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
          allDigits = allDigits * 10 + (c - '0');
          divisor *= 10;
          digitCount++;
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
    // trusted: the number has an exponent, it has more digits than a long holds,
    // or a double cannot hold allDigits exactly. Rebuilds the consumed span only
    // on this path, so the common short-decimal case stays allocation-free.
    if ( hasExp || digitCount > LONG_SAFE_DIGITS || allDigits > MAX_EXACT_WHOLE_NUMBER ) {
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
    double val = (double) allDigits / divisor;
    if ( negative ) val = -val;

    return ps.setValue(val);
  }
}
