/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.ENUM({
  package: 'foam.u2.chart',
  name: 'ChartStyle',

  documentation: `
    How a chart draws its bars, lines and areas: corners, gradients, line
    curves, dots and area shading. CLASSIC is the look every chart had before
    styles, so a chart or a saved flow that never picks one draws as it always
    did. The colours are the chart's ChartPalette, chosen separately, so any
    style goes with any palette.

    A line option set on the dataset beats the style: lineDefaults fill in
    only what the caller left unset.

    Java knows the values only by name, because a dashboard sink stores the
    choice; only the browser draws, so the look properties stay out of Java.
  `,

  properties: [
    {
      class: 'Int',
      name: 'barRadiusPx',
      generateJava: false,
      documentation: 'Corner radius of a bar\'s tip, in pixels; segments inside a stack stay square so they meet without gaps.'
    },
    {
      class: 'Boolean',
      name: 'gradient',
      generateJava: false,
      documentation: 'Fill bars and areas with their colour fading toward the base, instead of one flat colour.'
    },
    {
      class: 'Float',
      name: 'areaOpacity',
      generateJava: false,
      value: 0.25,
      documentation: 'How solid the shaded area under a filled line is: 0.25 lets the grid show through.'
    },
    {
      class: 'Map',
      name: 'lineDefaults',
      generateJava: false,
      documentation: `
        LineDataset values the style gives a line whose caller left them unset,
        such as { tension: 0.4, pointRadius: 3 } for smooth lines with dots.
      `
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
      barRadiusPx: 4,
      gradient: true,
      areaOpacity: 0.35,
      lineDefaults: { tension: 0.4, borderWidth: 2.5, pointRadius: 3 }
    },
    {
      name: 'SOFT',
      label: 'Soft',
      barRadiusPx: 4,
      areaOpacity: 0.4,
      lineDefaults: { tension: 0.4, borderWidth: 1.5, pointRadius: 0 }
    },
    {
      name: 'BOLD',
      label: 'Bold',
      // Heavy lines and large dots over a light area, for a chart read from
      // across a room or by someone who needs clearer marks. Classic already
      // draws 2 px lines with 3 px dots, so less would look the same.
      areaOpacity: 0.15,
      lineDefaults: { borderWidth: 3.5, pointRadius: 5 }
    }
  ]
});
