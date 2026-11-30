/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.ENUM({
  package: 'foam.u2.chart',
  name: 'ChartTheme',

  documentation: `
    How a chart looks: the colours its series take when the caller sets none,
    and the drawing style of its bars, lines and areas. CLASSIC is the look
    every chart had before themes, so a chart or a saved flow that never picks
    a theme draws as it always did.

    A colour a caller sets (a dataset's backgroundColor, a dashboard's Chart
    Colors) always beats the theme. So does a line option set on the dataset:
    the theme's lineDefaults fill in only what the caller left unset.

    Java knows the values only by name, because a dashboard sink stores the
    choice; only the browser draws, so the look properties stay out of Java.
  `,

  properties: [
    {
      class: 'StringArray',
      name: 'colors',
      generateJava: false,
      documentation: 'Series colours in order, as theme tokens ($primary400) or fixed values (#0072B2).'
    },
    {
      class: 'Int',
      name: 'barRadiusPx',
      generateJava: false,
      documentation: 'Corner radius of a bar that stands alone, in pixels; segments inside a stack stay square so they meet without gaps.'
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
        LineDataset values the theme gives a line whose caller left them unset,
        such as { tension: 0.4, pointRadius: 3 } for smooth lines with dots.
      `
    }
  ],

  values: [
    {
      name: 'CLASSIC',
      label: 'Classic',
      colors: [ '$primary400', '$orange400', '$green400', '$purple400', '$red400', '$blue400', '$grey400' ]
    },
    {
      name: 'VIVID',
      label: 'Vivid',
      colors: [ '$primary300', '$orange300', '$green300', '$purple300', '$red300', '$yellow500', '$grey400' ],
      barRadiusPx: 4,
      gradient: true,
      areaOpacity: 0.35,
      lineDefaults: { tension: 0.4, borderWidth: 2.5, pointRadius: 3 }
    },
    {
      name: 'PASTEL',
      label: 'Pastel',
      // The 200 shades: an app whose primary100 is near white would draw a bar
      // that barely shows.
      colors: [ '$primary200', '$orange200', '$green200', '$purple200', '$red200', '$yellow300', '$grey300' ],
      barRadiusPx: 4,
      areaOpacity: 0.4,
      lineDefaults: { tension: 0.4, borderWidth: 1.5, pointRadius: 0 }
    },
    {
      name: 'MONO',
      label: 'Mono',
      // Mid, light and dark shades take turns, so two neighbouring series never
      // look alike; 500 and 600 can both be near black, so they sit apart.
      colors: [ '$primary400', '$primary200', '$primary600', '$primary300', '$primary500', '$primary100' ],
      barRadiusPx: 2,
      areaOpacity: 0.2,
      lineDefaults: { pointRadius: 2 }
    },
    {
      name: 'COLOR_BLIND_SAFE',
      label: 'Color-blind safe',
      // The Okabe-Ito colours, which people with the common kinds of colour
      // blindness can still tell apart. Fixed values, so a dark theme does not
      // change them. Dots and thicker lines help further where hues are close.
      colors: [ '#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7' ],
      lineDefaults: { borderWidth: 2.5, pointRadius: 3 }
    }
  ]
});
