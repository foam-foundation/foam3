/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.ENUM({
  package: 'foam.u2.chart',
  name: 'TooltipMode',

  documentation: `
    Which lines a line chart's tooltip lists when the pointer is over the
    plot. INDEX lists every line at the nearest x, so visits on Home, Search
    and Cart at 9:00 read together; NEAREST lists only the line closest to
    the pointer, which reads better when ten lines cross. Each value decides
    through pick(), so a new behaviour is a new value.

    Java knows the values only by name, because a dashboard sink stores the
    choice; only the browser draws, so pick stays out of Java.
  `,

  properties: [
    {
      class: 'Function',
      name: 'pick',
      generateJava: false,
      documentation: `
        pick(hits, pointerY): the hits the tooltip lists, from hits, one per
        line with a value at the hovered x, each with py, its y in pixels.
      `,
      value: function(hits, pointerY) { return hits; }
    }
  ],

  values: [
    { name: 'INDEX', label: 'All Lines' },
    {
      name: 'NEAREST',
      label: 'Nearest Line',
      pick: function(hits, pointerY) {
        if ( ! hits.length ) return hits;
        return [ hits.reduce(function(best, h) {
          return Math.abs(h.py - pointerY) < Math.abs(best.py - pointerY) ? h : best;
        }) ];
      }
    }
  ]
});
