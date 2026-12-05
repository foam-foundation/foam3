/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// A style is a preset: each look property (bar corners, gradient, area
// shading, line width, the dots and the tooltip) takes the style's value until
// the chart sets its own. Draws charts with their own values and reads the SVG
// back. Its own test, not part of ChartPaletteStyleTest: the runner cuts a
// test's output at a fixed length. It reuses ChartViewTest's mount, lookup and
// event helpers.
foam.CLASS({
  package: 'foam.u2.chart.test',
  name: 'ChartLookTest',
  extends: 'foam.u2.chart.test.ChartPaletteStyleTest',

  requires: [
    'foam.u2.chart.PointDisplay',
    'foam.u2.chart.PointStyle',
    'foam.u2.chart.TooltipMode'
  ],

  methods: [
    async function runTest(x) {
      await this.testOwnLook(x);
      await this.testPoints(x);
      await this.testHover(x);
    },

    function dots(el, chart) {
      // The dots of the first line, whatever their shape.
      return Array.from(this.all(el, chart, 'series')[0].querySelectorAll('circle, path:not(.' + chart.myClass('line') + '):not(.' + chart.myClass('area') + ')'));
    },

    function hoverAt(el, chart, frac) {
      // Moves the pointer over the plot at frac of its width and height, and
      // returns the hover dots drawn.
      var overlay = this.all(el, chart, 'overlay')[0];
      var r = overlay.getBoundingClientRect();
      this.fire(overlay, 'mousemove', r.left + r.width * frac[0], r.top + r.height * frac[1]);
      return Array.from(overlay.previousElementSibling.querySelectorAll('circle, path'));
    },

    async function testOwnLook(x) {
      var data = [ { data: [ 10, 20 ], backgroundColor: '#ff0000' } ];

      // Vivid rounds and fades bars; a chart that turns the gradient off keeps
      // the rounded tips with a flat colour.
      var chart = this.BarChart.create({ labels: [ 'A', 'B' ], datasets: data, chartStyle: 'VIVID', gradient: false }, x);
      var el    = await this.mount(chart);
      var bars  = this.all(el, chart, 'bar');
      x.test(chart.barRadiusPx === 4 && bars.every(function(b) { return b.tagName === 'path' && b.getAttribute('fill') === '#ff0000'; }),
        'Own look: Vivid with Gradient off keeps its rounded tips in a flat colour. Got ' + bars.map(function(b) { return b.tagName + ' ' + b.getAttribute('fill'); }).join());
      this.unmount(chart);

      // Classic with a corner radius of its own rounds its bars.
      chart = this.BarChart.create({ labels: [ 'A', 'B' ], datasets: data, barRadiusPx: 6 }, x);
      el    = await this.mount(chart);
      bars  = this.all(el, chart, 'bar');
      x.test(bars.every(function(b) { return b.tagName === 'path' && /A6,6 /.test(b.getAttribute('d')); }),
        'Own look: a Classic chart with Bar Corner Radius 6 rounds its bars by 6');
      this.unmount(chart);

      // A chart's own area shading and line width win over Soft; a line's own
      // borderWidth still wins over the chart.
      chart = this.LineChart.create({ labels: [ 'a', 'b' ], chartStyle: 'SOFT', areaOpacity: 0.6, lineWidth: 4, datasets: [
        { data: [ 1, 2 ], fill: true },
        { data: [ 2, 1 ], borderWidth: 1 }
      ] }, x);
      el    = await this.mount(chart);
      var lines = this.all(el, chart, 'line');
      x.test(this.num(this.all(el, chart, 'area')[0], 'fill-opacity') === 0.6, 'Own look: Area Opacity 0.6 beats Soft\'s 0.4');
      x.test(this.num(lines[0], 'stroke-width') === 4 && this.num(lines[1], 'stroke-width') === 1,
        'Own look: Line Width 4 beats Soft, and a line\'s own borderWidth 1 beats the chart. Got ' + lines.map(function(l) { return l.getAttribute('stroke-width'); }).join());
      this.unmount(chart);

      // A property left unset still follows a style picked later.
      chart = this.LineChart.create({ labels: [ 'a', 'b' ], datasets: [ { data: [ 1, 2 ] } ] }, x);
      chart.chartStyle = 'BOLD';
      x.test(chart.lineWidth === 3.5 && chart.pointRadius === 5, 'Own look: an unset Line Width and Point Radius follow Bold. Got ' + chart.lineWidth + ', ' + chart.pointRadius);
    },

    async function testPoints(x) {
      var data = function() { return [ { data: [ 1, 3, 2 ] } ]; };

      // Each shape draws one mark per point: a circle stays a <circle>, the
      // others are a <path> with one line per side after the first corner.
      var sides = { CIRCLE: 0, SQUARE: 3, TRIANGLE: 2, DIAMOND: 3 };
      var wrong = [];
      for ( var name in sides ) {
        var chart = this.LineChart.create({ labels: [ 'a', 'b', 'c' ], pointStyle: name, datasets: data() }, x);
        var el    = await this.mount(chart);
        var dots  = this.dots(el, chart);
        var ok    = dots.length === 3 && dots.every(function(d) {
          return sides[name] === 0 ? d.tagName === 'circle' : d.tagName === 'path' && ( d.getAttribute('d').match(/L/g) || [] ).length === sides[name];
        });
        if ( ! ok ) wrong.push(name + ':' + dots.map(function(d) { return d.tagName; }).join('/'));
        this.unmount(chart);
      }
      x.test(wrong.length === 0, 'Points: each Point Shape draws its own mark on all three points. Wrong: ' + ( wrong.join(', ') || 'none' ));

      // A hollow dot is a ring in the line's colour around the card's colour.
      var chart = this.LineChart.create({ labels: [ 'a', 'b', 'c' ], hollowPoints: true, pointBorderWidth: 3,
        datasets: [ { data: [ 1, 3, 2 ], borderColor: '#00aa00' } ] }, x);
      var el    = await this.mount(chart);
      var dot   = this.dots(el, chart)[0];
      x.test(dot.getAttribute('stroke') === '#00aa00' && dot.getAttribute('fill') === this.token(chart, chart.HOLLOW_FILL) && this.num(dot, 'stroke-width') === 3,
        'Points: Hollow Points draws a 3 px ring in the line colour around the card colour. Got ' + dot.getAttribute('fill') + ' / ' + dot.getAttribute('stroke') + ' / ' + dot.getAttribute('stroke-width'));
      this.unmount(chart);

      // A line's own option beats the chart's.
      chart = this.LineChart.create({ labels: [ 'a', 'b', 'c' ], pointStyle: 'SQUARE', datasets: [ { data: [ 1, 3, 2 ], pointStyle: 'CIRCLE' } ] }, x);
      el    = await this.mount(chart);
      x.test(this.dots(el, chart).every(function(d) { return d.tagName === 'circle'; }), 'Points: a line\'s own Circle beats the chart\'s Square');
      this.unmount(chart);
    },

    async function testHover(x) {
      // On hover: no dots on the line, one dot on the hovered point, in the
      // line's shape.
      var chart = this.LineChart.create({ labels: [ 'a', 'b', 'c' ], pointDisplay: 'ON_HOVER', pointStyle: 'DIAMOND', datasets: [ { data: [ 1, 3, 2 ] } ] }, x);
      var el    = await this.mount(chart);
      x.test(this.dots(el, chart).length === 0, 'Hover: On Hover draws no dots on the line');
      var hover = this.hoverAt(el, chart, [ 0.5, 0.5 ]);
      x.test(hover.length === 1 && hover[0].tagName === 'path', 'Hover: On Hover draws one diamond on the hovered point. Got ' + hover.map(function(h) { return h.tagName; }).join());
      this.unmount(chart);

      chart = this.LineChart.create({ labels: [ 'a', 'b', 'c' ], pointDisplay: 'NEVER', datasets: [ { data: [ 1, 3, 2 ] } ] }, x);
      el    = await this.mount(chart);
      x.test(this.dots(el, chart).length === 0 && this.hoverAt(el, chart, [ 0.5, 0.5 ]).length === 0, 'Hover: Never draws no dots, hovered or not');
      this.unmount(chart);

      // Nearest Line lists only the line closest to the pointer; All Lines
      // lists both. At "b" High is 10 and Low is 0, so the top of the plot is
      // nearest High.
      var two = function(mode) {
        return this.LineChart.create({ labels: [ 'a', 'b', 'c' ], tooltipMode: mode, yMin: 0, yMax: 10, datasets: [
          { label: 'High', data: [ 10, 10, 10 ] }, { label: 'Low', data: [ 0, 0, 0 ] }
        ] }, x);
      }.bind(this);
      var rows = function(el, chart) { return Array.from(el.querySelectorAll('.' + chart.myClass('tooltip-row'))).map(function(r) { return r.textContent; }); };
      chart = two('NEAREST');
      el    = await this.mount(chart);
      hover = this.hoverAt(el, chart, [ 0.5, 0.05 ]);
      var listed = rows(el, chart);
      x.test(listed.length === 1 && listed[0].indexOf('High') !== -1 && hover.length === 1,
        'Hover: Nearest Line lists and marks only High near the top. Got ' + listed.join(' | '));
      this.unmount(chart);

      chart = two('INDEX');
      el    = await this.mount(chart);
      this.hoverAt(el, chart, [ 0.5, 0.05 ]);
      x.test(rows(el, chart).length === 2, 'Hover: All Lines lists both lines, as before. Got ' + rows(el, chart).join(' | '));
      this.unmount(chart);

      // A combo chart's line follows On Hover too: no dots, then one on the
      // hovered category's point, gone once the pointer leaves.
      chart = this.ComboChart.create({ labels: [ 'a', 'b', 'c' ], pointDisplay: 'ON_HOVER', pointStyle: 'SQUARE',
        datasets: [ { data: [ 5, 6, 7 ] }, { data: [ 1, 3, 2 ] } ] }, x);
      el    = await this.mount(chart);
      var series = this.all(el, chart, 'series')[0];
      var marks  = function() { return Array.from(series.querySelectorAll('circle, path:not(.' + chart.myClass('line') + ')')); };
      var before = marks().length;
      var hit    = this.all(el, chart, 'hit')[1];
      var box    = hit.getBoundingClientRect();
      this.fire(hit, 'mousemove', box.left + box.width / 2, box.top + box.height / 2);
      var during = marks();
      this.fire(hit, 'mouseleave', box.left, box.top);
      x.test(before === 0 && during.length === 1 && during[0].tagName === 'path' && marks().length === 0,
        'Hover: a combo line On Hover draws one square on the hovered category and clears it on leave. Got ' + before + ', ' + during.length + ', ' + marks().length);
      this.unmount(chart);
    }
  ]
});
