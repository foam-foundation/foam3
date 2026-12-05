/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// The Style and Palette fields of a dashboard chart's form: a flow saved
// before them loads as Classic, the form's choices reach the chart, and the
// line options follow the style until the user types a value. Its own test,
// not part of DashboardChartRenderTest, whose output already reaches the
// length the runner cuts at; it reuses that test's rows and requires.
foam.CLASS({
  package: 'foam.core.reflow.dashboard.test',
  name: 'DashboardChartPaletteStyleTest',
  extends: 'foam.core.reflow.dashboard.test.DashboardChartRenderTest',

  requires: [
    'foam.u2.chart.ChartPalette',
    'foam.u2.chart.ChartStyle'
  ],

  methods: [
    async function runTest(x) {
      x = x.createSubContext({ block: { value: {} } });
      await this.testPaletteAndStyle(x);
      this.testFieldsShown(x);
      this.testLineSwitchKeepsLook(x);
      this.testLookCacheKey(x);
    },

    async function testPaletteAndStyle(x) {
      var R = this.DashboardTestRow;

      // A flow saved before palettes and styles has neither field: it loads
      // as Classic, with the line options it always had.
      var old = foam.json.parseString('{"class":"foam.core.reflow.dashboard.DashboardLineChartDAOAgent","fill":true}', x);
      x.test(old.displaySink.chartStyle === this.ChartStyle.CLASSIC && old.displaySink.chartPalette === this.ChartPalette.CLASSIC,
        'Look: a flow saved before palettes and styles reads Classic in both');
      x.test(old.displaySink.tension === 0.1 && old.displaySink.pointRadius === 3,
        'Look: under Classic a line keeps Line Tension 0.1 and Point Radius 3. Got ' + old.displaySink.tension + ', ' + old.displaySink.pointRadius);

      // The form's Style and Palette reach the chart, each on its own.
      var bar = this.DashboardBarChartDAOAgent.create({}, x);
      bar.displaySink.arg1         = R.YEAR;
      bar.displaySink.chartStyle   = this.ChartStyle.VIVID;
      bar.displaySink.chartPalette = this.ChartPalette.COLOR_BLIND_SAFE;
      var chart = ( await this.rowsDAO(x).select(bar.createSink()) ).chart_;
      x.test(chart.chartStyle === this.ChartStyle.VIVID && chart.chartPalette === this.ChartPalette.COLOR_BLIND_SAFE,
        'Look: the Vivid style and the Color-blind safe palette in a bar chart\'s form reach the chart');

      // Line Tension and Point Radius follow the style until the user types a value.
      var line = this.DashboardLineChartDAOAgent.create({}, x);
      var s    = line.displaySink;
      s.arg1       = R.MONTH;
      s.chartStyle = this.ChartStyle.SOFT;
      x.test(s.tension === 0.4 && s.pointRadius === 0, 'Look: Soft shows Line Tension 0.4 and Point Radius 0 in the form. Got ' + s.tension + ', ' + s.pointRadius);
      s.tension = 0;
      chart = ( await this.rowsDAO(x).select(line.createSink()) ).chart_;
      x.test(chart.chartStyle === this.ChartStyle.SOFT && chart.datasets[0].tension === 0,
        'Look: a Line Tension the user typed, 0, beats Soft. Got ' + chart.datasets[0].tension);
    },

    function testFieldsShown(x) {
      // Every chart sink shows Style under Display and Palette under Colors,
      // or under Display when the sink has no Colors section. A sink whose
      // section hides the mixin's fields (isAvailable false) would keep its
      // chart Classic with no way to change it.
      var SINKS = [ 'Bar', 'Pie', 'StackedBar', 'Line', 'MultiLine', 'Scatter', 'Bubble', 'Candlestick', 'Radar',
        'Heatmap', 'Sunburst', 'Histogram', 'Waterfall', 'Funnel', 'BoxPlot', 'Treemap', 'PolarArea', 'Gauge',
        'Bullet', 'Sankey', 'Combo', 'RangeBar' ];
      var sectionOf = function(name, prop) {
        var cls = foam.lookup('foam.core.reflow.dashboard.Dashboard' + name + 'Sink');
        return cls.getAxiomsByClass(foam.layout.SectionAxiom).find(function(s) {
          return ( s.properties || [] ).indexOf(prop) !== -1;
        });
      };
      var shownIn = function(name, prop, want) {
        var s = sectionOf(name, prop);
        return !! s && s.isAvailable() && s.name === want;
      };
      var hasColors = function(name) { return !! sectionOf(name, 'colors'); };
      var wrong = SINKS.filter(function(name) {
        return ! shownIn(name, 'chartStyle', 'displayOptions') ||
          ! shownIn(name, 'chartPalette', hasColors(name) ? 'colorConfig' : 'displayOptions');
      });
      x.test(wrong.length === 0, 'Look: every chart sink shows Style under Display and Palette under Colors. Wrong on: ' + ( wrong.join(', ') || 'none' ));
      // The calendar draws no styled marks and takes no palette, so the two
      // fields there would do nothing.
      x.test(! sectionOf('Calendar', 'chartStyle').isAvailable() && ! sectionOf('Calendar', 'chartPalette').isAvailable(),
        'Look: the calendar hides Style and Palette');
    },

    function testLineSwitchKeepsLook(x) {
      // Filling in Group By turns a line chart into one line per group, on a
      // new sink; the style and palette picked before move with it, and back.
      var MultiLine = foam.lookup('foam.core.reflow.dashboard.DashboardMultiLineSink');
      var agent = this.DashboardLineChartDAOAgent.create({}, x);
      agent.displaySink.arg1         = this.DashboardTestRow.MONTH;
      agent.displaySink.chartStyle   = this.ChartStyle.VIVID;
      agent.displaySink.chartPalette = this.ChartPalette.MONO;
      agent.displaySink.yFunc        = this.DashboardTestRow.YEAR;
      agent.createSink();
      var kept = function() {
        return agent.displaySink.chartStyle === this.ChartStyle.VIVID && agent.displaySink.chartPalette === this.ChartPalette.MONO;
      }.bind(this);
      x.test(MultiLine.isInstance(agent.displaySink) && kept(), 'Look: Vivid and Mono stay when Group By switches to several lines');
      agent.displaySink.clearProperty('yFunc');
      agent.createSink();
      x.test(! MultiLine.isInstance(agent.displaySink) && kept(), 'Look: Vivid and Mono stay when clearing Group By goes back to one line');
    },

    function testLookCacheKey(x) {
      // Two charts on one query with a different palette or style need their
      // own cache keys, or the second would draw with the first one's look.
      var make = function() {
        var s = this.DashboardPieChartDAOAgent.create({}, x).displaySink;
        s.arg1 = this.DashboardTestRow.YEAR;
        return s;
      }.bind(this);
      var a = make(), b = make(), c = make();
      b.chartPalette = this.ChartPalette.MONO;
      c.chartStyle   = this.ChartStyle.SOFT;
      x.test(a.toString() !== b.toString() && a.toString() !== c.toString(),
        'Look: pies on one query with another palette or style get their own cache keys');
    }
  ]
});
