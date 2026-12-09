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

  constants: [
    {
      name: 'BASE',
      documentation: `
        Each look property's value when a style gives none: the look every
        chart had before styles. A dashboard line form starts Line Tension at
        0.1 instead of 0, as it did before styles, by passing its own
        fallback to look(). The keys are ChartView property names, and
        a dashboard form field has the same name, except lineTension, which
        saved flows already store as tension. A key with no property sets
        nothing; DashboardChartLookTest checks every key.
      `,
      value: {
        barRadiusPx:      0,
        gradient:         false,
        areaOpacity:      0.25,
        lineWidth:        2,
        lineTension:      0,
        pointRadius:      3,
        pointStyle:       'CIRCLE',
        pointDisplay:     'ALWAYS',
        hollowPoints:     false,
        pointBorderWidth: 2,
        tooltipMode:      'INDEX'
      }
    }
  ],

  properties: [
    {
      class: 'Map',
      name: 'defaults',
      generateJava: false,
      documentation: `
        The starting value of each ChartView look property this style sets,
        by property name, such as { lineTension: 0.4, pointRadius: 3 } for
        smooth lines with dots. A property left out takes BASE.
      `
    },
    {
      class: 'Function',
      name: 'look',
      generateJava: false,
      documentation: `
        look(name, opt_fallback): the value this style gives the look property
        name; when it gives none, opt_fallback if passed, otherwise BASE.
      `,
      value: function(name, opt_fallback) {
        var d = this.defaults;
        if ( d && d.hasOwnProperty(name) ) return d[name];
        return opt_fallback !== undefined ? opt_fallback : this.BASE[name];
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
