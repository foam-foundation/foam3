/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.ENUM({
  package: 'foam.u2.chart',
  name: 'ChartPalette',

  documentation: `
    The colours a chart's series take when the caller sets none. CLASSIC is
    the set every chart had before palettes, so a chart or a saved flow that
    never picks one draws as it always did. How the chart draws (corners,
    gradients, line curves) is its ChartStyle, chosen separately, so any
    palette goes with any style.

    A colour the caller sets (a dataset's backgroundColor, a dashboard's Chart
    Colors) always beats the palette.

    Java knows the values only by name, because a dashboard sink stores the
    choice; only the browser draws, so the colours stay out of Java.
  `,

  properties: [
    {
      class: 'StringArray',
      name: 'colors',
      generateJava: false,
      documentation: 'Series colours in order, as theme tokens ($primary400) or fixed values (#0072B2).'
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
      colors: [ '$primary300', '$orange300', '$green300', '$purple300', '$red300', '$yellow500', '$grey400' ]
    },
    {
      name: 'PASTEL',
      label: 'Pastel',
      // The 200 shades: an app whose primary100 is near white would draw a bar
      // that barely shows.
      colors: [ '$primary200', '$orange200', '$green200', '$purple200', '$red200', '$yellow300', '$grey300' ]
    },
    {
      name: 'MONO',
      label: 'Mono',
      // Mid, light and dark shades take turns, so two neighbouring series never
      // look alike; 500 and 600 can both be near black, so they sit apart.
      colors: [ '$primary400', '$primary200', '$primary600', '$primary300', '$primary500', '$primary100' ]
    },
    {
      name: 'COLOR_BLIND_SAFE',
      label: 'Color-blind safe',
      // The Okabe-Ito colours, which people with the common kinds of colour
      // blindness can still tell apart. Fixed values, so a dark theme does not
      // change them.
      colors: [ '#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7' ]
    }
  ]
});
