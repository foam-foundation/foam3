/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.ENUM({
  package: 'foam.u2.chart',
  name: 'PointStyle',

  documentation: `
    The shape of the dot on each point of a line: a circle, square, triangle
    or diamond. A shape tells two lines apart where their colours are hard to
    tell apart. Each value draws its own shape through draw(), so a new shape
    is a new value. ChartView.drawPoint picks the value and draws every dot,
    the hover dot included, so a line keeps one shape throughout.

    Java knows the values only by name, because a dashboard sink stores the
    choice; only the browser draws, so draw stays out of Java.
  `,

  properties: [
    {
      class: 'Function',
      name: 'draw',
      generateJava: false,
      documentation: `
        draw(parent, x, y, r, fill, stroke, strokeWidth): starts the shape
        centred on x, y and r pixels from its centre to its edge inside
        parent, and returns it for the caller to end. A filled dot passes no
        stroke.
      `,
      value: function(parent, x, y, r, fill, stroke, strokeWidth) {
        return parent.start('circle').attrs(this.paint_({ cx: x, cy: y, r: r }, fill, stroke, strokeWidth));
      }
    },
    {
      class: 'Function',
      name: 'paint_',
      generateJava: false,
      documentation: 'paint_(attrs, fill, stroke, strokeWidth): attrs with the fill and, for a hollow dot, the ring.',
      value: function(attrs, fill, stroke, strokeWidth) {
        attrs.fill = fill;
        if ( stroke ) {
          attrs.stroke = stroke;
          attrs['stroke-width'] = strokeWidth;
        }
        return attrs;
      }
    },
    {
      class: 'Function',
      name: 'polygon_',
      generateJava: false,
      documentation: 'polygon_(parent, corners, fill, stroke, strokeWidth): a closed <path> through corners, each [ x, y ].',
      value: function(parent, corners, fill, stroke, strokeWidth) {
        var p = foam.u2.chart.SVGPath.create().moveTo(corners[0][0], corners[0][1]);
        for ( var i = 1 ; i < corners.length ; i++ ) p.lineTo(corners[i][0], corners[i][1]);
        return parent.start('path').attrs(this.paint_({ d: p.close().toString() }, fill, stroke, strokeWidth));
      }
    }
  ],

  values: [
    { name: 'CIRCLE', label: 'Circle' },
    {
      name: 'SQUARE',
      label: 'Square',
      // A square of side 2r looks larger than a circle of radius r, so its
      // half-side is shrunk to keep the same area: r * 0.886 (sqrt(pi) / 2).
      draw: function(parent, x, y, r, fill, stroke, strokeWidth) {
        var h = r * Math.sqrt(Math.PI) / 2;
        return this.polygon_(parent, [ [ x - h, y - h ], [ x + h, y - h ], [ x + h, y + h ], [ x - h, y + h ] ], fill, stroke, strokeWidth);
      }
    },
    {
      name: 'TRIANGLE',
      label: 'Triangle',
      // Points up, its corners on a circle a third larger than r, so it reads
      // about as big as a circle dot of radius r.
      draw: function(parent, x, y, r, fill, stroke, strokeWidth) {
        var R = r * 4 / 3, dx = R * Math.sqrt(3) / 2;
        return this.polygon_(parent, [ [ x, y - R ], [ x + dx, y + R / 2 ], [ x - dx, y + R / 2 ] ], fill, stroke, strokeWidth);
      }
    },
    {
      name: 'DIAMOND',
      label: 'Diamond',
      // A square turned 45 degrees: its corners a quarter further out than
      // r, so it reads about as big as a circle dot of radius r.
      draw: function(parent, x, y, r, fill, stroke, strokeWidth) {
        var R = r * 1.25;
        return this.polygon_(parent, [ [ x, y - R ], [ x + R, y ], [ x, y + R ], [ x - R, y ] ], fill, stroke, strokeWidth);
      }
    }
  ]
});
