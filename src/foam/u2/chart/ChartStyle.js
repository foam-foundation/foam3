/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.ENUM({
  package: 'foam.u2.chart',
  name: 'ChartStyle',

  documentation: `
    A preset for how a chart draws its bars, lines and areas. A style only
    gives starting values for the chart's look properties (ChartView
    barRadiusPx, gradient, areaOpacity, lineWidth, lineTension, pointRadius,
    pointStyle, pointDisplay and hollowPoints); a value set on the chart, or
    in a dashboard chart's form, wins over the style. CLASSIC sets nothing,
    so a chart or a saved flow that never picks a style draws as it always
    did. The colours are the chart's ChartPalette, chosen separately, so any
    style goes with any palette.

    Java knows the values only by name, because a dashboard sink stores the
    choice; only the browser draws, so the presets stay out of Java.
  `,

  properties: [
    {
      class: 'Map',
      name: 'defaults',
      generateJava: false,
      documentation: `
        The starting value of each ChartView look property this style sets,
        by property name, such as { lineTension: 0.4, pointRadius: 3 } for
        smooth lines with dots. A property left out keeps its own default.
      `
    },
    {
      class: 'Function',
      name: 'lookValue',
      generateJava: false,
      documentation: 'lookValue(name, fallback): the value this style gives the look property name, or fallback when it gives none.',
      value: function(name, fallback) {
        var d = this.defaults;
        return d && d.hasOwnProperty(name) ? d[name] : fallback;
      }
    }
  ],

  values: [
    {
      name: 'CLASSIC',
      label: 'Classic'
    },
    {
      name: 'VIVID',
      label: 'Vivid',
      defaults: { barRadiusPx: 4, gradient: true, areaOpacity: 0.35, lineTension: 0.4, lineWidth: 2.5, pointRadius: 3 }
    },
    {
      name: 'SOFT',
      label: 'Soft',
      defaults: { barRadiusPx: 4, areaOpacity: 0.4, lineTension: 0.4, lineWidth: 1.5, pointRadius: 0 }
    },
    {
      name: 'BOLD',
      label: 'Bold',
      // Heavy lines and large dots over a light area, for a chart read from
      // across a room or by someone who needs clearer marks. Classic already
      // draws 2 px lines with 3 px dots, so less would look the same.
      defaults: { areaOpacity: 0.15, lineWidth: 3.5, pointRadius: 5 }
    }
  ]
});
