/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// The Theme field of a dashboard chart's form: a flow saved before themes
// loads as Classic, the form's theme reaches the chart, and the line options
// follow the theme until the user types a value. Its own test, not part of
// DashboardChartRenderTest, whose output already reaches the length the
// runner cuts at; it reuses that test's rows and requires.
foam.CLASS({
  package: 'foam.core.reflow.dashboard.test',
  name: 'DashboardChartThemeTest',
  extends: 'foam.core.reflow.dashboard.test.DashboardChartRenderTest',

  requires: [
    'foam.u2.chart.ChartTheme'
  ],

  methods: [
    async function runTest(x) {
      x = x.createSubContext({ block: { value: {} } });
      await this.testThemes(x);
      this.testThemeFieldShown(x);
      this.testLineSwitchKeepsTheme(x);
      this.testThemeCacheKey(x);
    },

    async function testThemes(x) {
      var R = this.DashboardTestRow;

      // A flow saved before themes has no chartTheme: it loads as Classic,
      // with the line options it always had.
      var old = foam.json.parseString('{"class":"foam.core.reflow.dashboard.DashboardLineChartDAOAgent","fill":true}', x);
      x.test(old.displaySink.chartTheme === this.ChartTheme.CLASSIC, 'Theme: a flow saved before themes reads Classic');
      x.test(old.displaySink.tension === 0.1 && old.displaySink.pointRadius === 3,
        'Theme: under Classic a line keeps Line Tension 0.1 and Point Radius 3. Got ' + old.displaySink.tension + ', ' + old.displaySink.pointRadius);

      // The form's Theme reaches the chart.
      var bar = this.DashboardBarChartDAOAgent.create({}, x);
      bar.displaySink.arg1       = R.YEAR;
      bar.displaySink.chartTheme = this.ChartTheme.VIVID;
      var chart = ( await this.rowsDAO(x).select(bar.createSink()) ).chart_;
      x.test(chart.chartTheme === this.ChartTheme.VIVID, 'Theme: Vivid in a bar chart\'s form reaches the chart');

      // Line Tension and Point Radius follow the theme until the user types a value.
      var line = this.DashboardLineChartDAOAgent.create({}, x);
      var s    = line.displaySink;
      s.arg1       = R.MONTH;
      s.chartTheme = this.ChartTheme.PASTEL;
      x.test(s.tension === 0.4 && s.pointRadius === 0, 'Theme: Pastel shows Line Tension 0.4 and Point Radius 0 in the form. Got ' + s.tension + ', ' + s.pointRadius);
      s.tension = 0;
      chart = ( await this.rowsDAO(x).select(line.createSink()) ).chart_;
      x.test(chart.chartTheme === this.ChartTheme.PASTEL && chart.datasets[0].tension === 0,
        'Theme: a Line Tension the user typed, 0, beats Pastel. Got ' + chart.datasets[0].tension);
    },

    function testThemeFieldShown(x) {
      // Every chart sink shows Theme in a section the form draws. A sink
      // whose own section hides the mixin's fields (isAvailable false) would
      // keep its chart Classic with no way to change it.
      var SINKS = [ 'Bar', 'Pie', 'StackedBar', 'Line', 'MultiLine', 'Scatter', 'Bubble', 'Candlestick', 'Radar',
        'Heatmap', 'Sunburst', 'Histogram', 'Waterfall', 'Funnel', 'BoxPlot', 'Treemap', 'PolarArea', 'Gauge',
        'Bullet', 'Sankey', 'Combo', 'RangeBar' ];
      var shown = function(name) {
        var cls = foam.lookup('foam.core.reflow.dashboard.Dashboard' + name + 'Sink');
        var section = cls.getAxiomsByClass(foam.layout.SectionAxiom).find(function(s) {
          return ( s.properties || [] ).indexOf('chartTheme') !== -1;
        });
        return !! section && section.isAvailable();
      };
      var hidden = SINKS.filter(function(name) { return ! shown(name); });
      x.test(hidden.length === 0, 'Theme: every chart sink shows the Theme field. Hidden on: ' + ( hidden.join(', ') || 'none' ));
      // The calendar draws no themed marks, so a Theme field there would do nothing.
      x.test(! shown('Calendar'), 'Theme: the calendar hides the Theme field');
    },

    function testLineSwitchKeepsTheme(x) {
      // Filling in Group By turns a line chart into one line per group, on a
      // new sink; the theme picked before moves with it, and back again.
      var MultiLine = foam.lookup('foam.core.reflow.dashboard.DashboardMultiLineSink');
      var agent = this.DashboardLineChartDAOAgent.create({}, x);
      agent.displaySink.arg1       = this.DashboardTestRow.MONTH;
      agent.displaySink.chartTheme = this.ChartTheme.VIVID;
      agent.displaySink.yFunc      = this.DashboardTestRow.YEAR;
      agent.createSink();
      x.test(MultiLine.isInstance(agent.displaySink) && agent.displaySink.chartTheme === this.ChartTheme.VIVID,
        'Theme: Vivid stays when Group By switches to several lines. Got ' + agent.displaySink.chartTheme.name);
      agent.displaySink.clearProperty('yFunc');
      agent.createSink();
      x.test(! MultiLine.isInstance(agent.displaySink) && agent.displaySink.chartTheme === this.ChartTheme.VIVID,
        'Theme: Vivid stays when clearing Group By goes back to one line. Got ' + agent.displaySink.chartTheme.name);
    },

    function testThemeCacheKey(x) {
      // Two charts on one query with different themes need two cache keys,
      // or the second would draw with the first one's theme.
      var a = this.DashboardPieChartDAOAgent.create({}, x).displaySink;
      var b = this.DashboardPieChartDAOAgent.create({}, x).displaySink;
      a.arg1 = this.DashboardTestRow.YEAR; b.arg1 = this.DashboardTestRow.YEAR;
      b.chartTheme = this.ChartTheme.MONO;
      x.test(a.toString() !== b.toString(), 'Theme: a Classic pie and a Mono pie on one query get different cache keys');
    }
  ]
});
