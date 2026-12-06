/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.ENUM({
  package: 'foam.u2.chart',
  name: 'PointDisplay',

  documentation: `
    When a line shows dots: on every point (ALWAYS), only on the point the
    pointer is over (ON_HOVER), or never. ON_HOVER keeps a busy line clean and
    still marks the value the tooltip reads out. Each value decides through
    radii(), so a new behaviour is a new value.

    Java knows the values only by name, because a dashboard sink stores the
    choice; only the browser draws, so radii stays out of Java.
  `,

  properties: [
    {
      class: 'Function',
      name: 'radii',
      generateJava: false,
      documentation: `
        radii(pointRadius, pointHoverRadius): { dot, hover }, the radius in
        pixels of the dot on each point and of the dot on the hovered point;
        0 draws none.
      `,
      value: function(pointRadius, pointHoverRadius) {
        return { dot: pointRadius, hover: pointHoverRadius };
      }
    }
  ],

  values: [
    { name: 'ALWAYS', label: 'Always' },
    {
      name: 'ON_HOVER',
      label: 'On Hover',
      radii: function(pointRadius, pointHoverRadius) { return { dot: 0, hover: pointHoverRadius }; }
    },
    {
      name: 'NEVER',
      label: 'Never',
      radii: function() { return { dot: 0, hover: 0 }; }
    }
  ]
});
