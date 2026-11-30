/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// Draws bar and line charts under each ChartTheme and reads the SVG back:
// the colours, rounded corners, gradients and line options a theme sets, and
// that a caller's own colour or line option still wins. Its own test, not part
// of ChartViewTest: the runner cuts a test's output at a fixed length, and
// ChartViewTest already passes it, so a failure at its end would show only
// in the FAILED count. It reuses ChartViewTest's mount and lookup helpers.
foam.CLASS({
  package: 'foam.u2.chart.test',
  name: 'ChartThemeTest',
  extends: 'foam.u2.chart.test.ChartViewTest',

  requires: [
    'foam.u2.chart.ChartTheme'
  ],

  methods: [
    async function runTest(x) {
      await this.testThemes(x);
      await this.testThemeLines(x);
    },

    function token(view, t) { return foam.CSS.returnTokenValue(t, view.cls_, view.__subContext__); },

    function fills(el, view) {
      return this.all(el, view, 'bar').map(function(b) { return b.getAttribute('fill'); });
    },

    async function testThemes(x) {
      // Bars draw label by label, so fills come A-first, A-second, B-first, B-second.
      var data = [ { data: [ 10, 20 ] }, { data: [ 30, 40 ] } ];

      // Classic is the look before themes: flat theme colours, square bars, no gradients.
      var chart = this.BarChart.create({ labels: [ 'A', 'B' ], datasets: data }, x);
      var el    = await this.mount(chart);
      var f     = this.fills(el, chart);
      x.test(chart.chartTheme === this.ChartTheme.CLASSIC, 'Theme: a chart that picks none is Classic');
      x.test(f[0] === this.token(chart, '$primary400') && f[1] === this.token(chart, '$orange400'),
        'Theme: Classic colours are $primary400 then $orange400. Got ' + f.join());
      x.test(this.all(el, chart, 'bar').every(function(b) { return ! b.hasAttribute('rx'); }) && ! el.querySelector('defs'),
        'Theme: Classic bars are square and the chart writes no gradient');
      this.unmount(chart);

      // Mono takes its colours from the primary shades, dark and light in turn.
      chart = this.BarChart.create({ labels: [ 'A', 'B' ], datasets: data, chartTheme: 'MONO' }, x);
      el    = await this.mount(chart);
      f     = this.fills(el, chart);
      x.test(f[0] === this.token(chart, '$primary600') && f[1] === this.token(chart, '$primary300'),
        'Theme: Mono colours are $primary600 then $primary300. Got ' + f.join());
      x.test(this.num(this.all(el, chart, 'bar')[0], 'rx') === 2, 'Theme: Mono rounds a bar by 2 px');
      this.unmount(chart);

      // A colour the caller sets beats the theme's colours.
      chart = this.BarChart.create({ labels: [ 'A' ], datasets: [ { data: [ 5 ], backgroundColor: '#ff0000' } ], chartTheme: 'MONO' }, x);
      el    = await this.mount(chart);
      x.test(this.fills(el, chart)[0] === '#ff0000', 'Theme: a dataset backgroundColor wins over Mono. Got ' + this.fills(el, chart)[0]);
      this.unmount(chart);

      // Vivid: rounded bars filled with a gradient of the bar's own colour.
      chart = this.BarChart.create({ labels: [ 'A' ], datasets: [ { data: [ 5 ], backgroundColor: '#ff0000' } ], chartTheme: 'VIVID' }, x);
      el    = await this.mount(chart);
      var bar  = this.all(el, chart, 'bar')[0];
      var m    = /^url\(#(.+)\)$/.exec(bar.getAttribute('fill'));
      var grad = m && el.querySelector('linearGradient[id="' + m[1] + '"]');
      x.test(!! grad, 'Theme: a Vivid bar is filled with a gradient the chart wrote. Got ' + bar.getAttribute('fill'));
      x.test(grad && Array.from(grad.querySelectorAll('stop')).every(function(s) { return s.getAttribute('stop-color') === '#ff0000'; }),
        'Theme: the gradient fades the bar\'s own colour, #ff0000');
      x.test(this.num(bar, 'rx') === 4, 'Theme: a Vivid bar has 4 px corners. Got ' + bar.getAttribute('rx'));
      this.unmount(chart);

      // A stack keeps square segments, so they meet without notches.
      chart = this.BarChart.create({ labels: [ 'A' ], datasets: data, stacked: true, chartTheme: 'VIVID' }, x);
      el    = await this.mount(chart);
      x.test(this.all(el, chart, 'bar').every(function(b) { return ! b.hasAttribute('rx'); }), 'Theme: stacked segments stay square under Vivid');
      this.unmount(chart);

      // Two Vivid charts on one page: each fill points at a gradient inside
      // its own chart, never at the other chart's.
      var one = this.BarChart.create({ labels: [ 'A' ], datasets: [ { data: [ 1 ] } ], chartTheme: 'VIVID' }, x);
      var two = this.BarChart.create({ labels: [ 'A' ], datasets: [ { data: [ 1 ] } ], chartTheme: 'VIVID' }, x);
      var e1  = await this.mount(one);
      var e2  = await this.mount(two);
      var id1 = /#(.+)\)/.exec(this.all(e1, one, 'bar')[0].getAttribute('fill'))[1];
      var id2 = /#(.+)\)/.exec(this.all(e2, two, 'bar')[0].getAttribute('fill'))[1];
      x.test(id1 !== id2 && e1.querySelector('[id="' + id1 + '"]') && e2.querySelector('[id="' + id2 + '"]'),
        'Theme: two charts on one page get their own gradient ids. Got ' + id1 + ' and ' + id2);
      // A legend click redraws the chart; the new bars point at a gradient
      // the redraw wrote, not at one from the drawing before.
      var tc = this.BarChart.create({ labels: [ 'A' ], datasets: [ { label: 'P', data: [ 1 ] }, { label: 'Q', data: [ 2 ] } ], chartTheme: 'VIVID' }, x);
      var et = await this.mount(tc);
      tc.toggleSeries(0);
      await this.redraw(function() { return this.all(et, tc, 'bar').length === 1; }.bind(this));
      var fill = this.all(et, tc, 'bar')[0].getAttribute('fill');
      var gid  = /#(.+)\)/.exec(fill)[1];
      x.test(!! et.querySelector('linearGradient[id="' + gid + '"]'), 'Theme: after a legend click the bar still finds its gradient. Got ' + fill);
      this.unmount(tc);
      this.unmount(one);
      this.unmount(two);

      // A bar below zero has its tip at the bottom, so its gradient is solid there.
      chart = this.BarChart.create({ labels: [ 'A', 'B' ], datasets: [ { data: [ 5, -5 ], backgroundColor: '#00ff00' } ], chartTheme: 'VIVID' }, x);
      el    = await this.mount(chart);
      var ends = this.all(el, chart, 'bar').map(function(b) {
        var g = el.querySelector('linearGradient[id="' + /#(.+)\)/.exec(b.getAttribute('fill'))[1] + '"]');
        return g.getAttribute('y1') + '>' + g.getAttribute('y2');
      });
      x.test(ends[0] === '0>1' && ends[1] === '1>0', 'Theme: an upright bar fades downward and a bar below zero upward. Got ' + ends.join());
      this.unmount(chart);
    },

    async function testThemeLines(x) {
      // Vivid smooths a line, thickens it and adds dots, but only where the
      // caller left the option unset: tension 0 stays straight.
      var chart = this.LineChart.create({ labels: [ 'a', 'b', 'c' ], chartTheme: 'VIVID', datasets: [
        { label: 'Theme', data: [ 1, 3, 2 ] },
        { label: 'Own',   data: [ 2, 1, 3 ], tension: 0, borderWidth: 1 }
      ] }, x);
      var el    = await this.mount(chart);
      var lines = this.all(el, chart, 'line');
      x.test(/C/.test(lines[0].getAttribute('d')) && ! /C/.test(lines[1].getAttribute('d')),
        'Theme: Vivid curves a line with no tension, and a line with tension 0 stays straight');
      x.test(this.num(lines[0], 'stroke-width') === 2.5 && this.num(lines[1], 'stroke-width') === 1,
        'Theme: Vivid draws 2.5 px lines, and a line\'s own borderWidth 1 wins. Got ' + lines.map(function(l) { return l.getAttribute('stroke-width'); }).join());
      x.test(chart.datasets[0].hasOwnProperty('tension') === false, 'Theme: the theme leaves the caller\'s dataset untouched');
      this.unmount(chart);

      // Pastel: no dots, and a softer shaded area. Classic keeps 0.25.
      chart = this.LineChart.create({ labels: [ 'a', 'b' ], chartTheme: 'PASTEL', datasets: [ { data: [ 1, 2 ], fill: true } ] }, x);
      el    = await this.mount(chart);
      x.test(this.all(el, chart, 'series')[0].querySelectorAll('circle').length === 0, 'Theme: Pastel draws no dots');
      x.test(this.num(this.all(el, chart, 'area')[0], 'fill-opacity') === 0.4, 'Theme: a Pastel area is 0.4 solid');
      this.unmount(chart);

      // A stacked band stays one solid colour under a gradient theme, so the
      // band below never shows through it.
      chart = this.LineChart.create({ labels: [ 'a', 'b' ], chartTheme: 'VIVID', stacked: true,
        datasets: [ { data: [ 1, 2 ], backgroundColor: '#0000ff' }, { data: [ 2, 1 ] } ] }, x);
      el    = await this.mount(chart);
      var bands = this.all(el, chart, 'area');
      x.test(bands.length === 2 && bands.every(function(b) { return b.getAttribute('fill').indexOf('url(') !== 0 && getComputedStyle(b).fillOpacity === '1'; }),
        'Theme: stacked bands under Vivid are solid, with no gradient. Got ' + bands.map(function(b) { return b.getAttribute('fill'); }).join());
      this.unmount(chart);

      chart = this.LineChart.create({ labels: [ 'a', 'b' ], datasets: [ { data: [ 1, 2 ], fill: true } ] }, x);
      el    = await this.mount(chart);
      var area = this.all(el, chart, 'area')[0];
      x.test(Number(getComputedStyle(area).fillOpacity) === 0.25, 'Theme: a Classic area stays 0.25 solid, as before themes');
      this.unmount(chart);
    }
  ]
});
