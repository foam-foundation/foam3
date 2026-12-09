/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// The look fields of a dashboard chart's form: each follows the Style until
// the user changes it, reaches the chart, and a flow saved before them draws
// as it did. Its own test, not part of DashboardChartPaletteStyleTest: the
// runner cuts a test's output at a fixed length. It reuses that test's rows
// and requires.
foam.CLASS({
  package: 'foam.core.reflow.dashboard.test',
  name: 'DashboardChartLookTest',
  extends: 'foam.core.reflow.dashboard.test.DashboardChartPaletteStyleTest',

  requires: [
    'foam.u2.chart.PointDisplay',
    'foam.u2.chart.PointStyle',
    'foam.u2.chart.TooltipMode'
  ],

  methods: [
    async function runTest(x) {
      x = x.createSubContext({ block: { value: {} } });
      await this.testLineLook(x);
      await this.testBarLook(x);
      this.testOldPoints(x);
      this.testLookFieldsShown(x);
      this.testGradientShown(x);
      this.testStyleKeys(x);
    },

    function mode(s, prop) {
      // How the form shows prop on sink s: RW or HIDDEN.
      var C = foam.lang.ConstantSlot;
      return prop.createVisibilityFor(C.create({ value: s }), C.create({ value: foam.u2.ControllerMode.EDIT })).get();
    },

    async function testLineLook(x) {
      var R    = this.DashboardTestRow;
      var line = this.DashboardLineChartDAOAgent.create({}, x);
      var s    = line.displaySink;
      s.arg1       = R.MONTH;
      s.chartStyle = this.ChartStyle.VIVID;
      x.test(s.lineWidth === 2.5 && s.gradient === true && s.pointDisplay === this.PointDisplay.ALWAYS && s.pointStyle === this.PointStyle.CIRCLE,
        'Line look: under Vivid the form shows Line Width 2.5, Gradient Fill on, Points Always, Point Shape Circle. Got ' +
        [ s.lineWidth, s.gradient, s.pointDisplay.name, s.pointStyle.name ].join(', '));

      s.lineWidth        = 4;
      s.gradient         = false;
      s.pointDisplay     = this.PointDisplay.ON_HOVER;
      s.pointStyle       = this.PointStyle.SQUARE;
      s.hollowPoints     = true;
      s.pointBorderWidth = 3;
      s.tooltipMode      = this.TooltipMode.NEAREST;
      var chart = ( await this.rowsDAO(x).select(line.createSink()) ).chart_;
      x.test(chart.lineWidth === 4 && chart.gradient === false && chart.pointDisplay === this.PointDisplay.ON_HOVER &&
          chart.pointStyle === this.PointStyle.SQUARE && chart.hollowPoints && chart.pointBorderWidth === 3 &&
          chart.tooltipMode === this.TooltipMode.NEAREST,
        'Line look: every look field the user set reaches the chart, over Vivid');

      s.chartStyle = this.ChartStyle.BOLD;
      x.test(s.lineWidth === 4 && s.pointRadius === 5, 'Line look: Bold leaves the typed Line Width 4 and moves the untouched Point Radius to 5. Got ' + s.lineWidth + ', ' + s.pointRadius);
    },

    async function testBarLook(x) {
      var bar = this.DashboardBarChartDAOAgent.create({}, x);
      var s   = bar.displaySink;
      s.arg1       = this.DashboardTestRow.YEAR;
      s.chartStyle = this.ChartStyle.VIVID;
      s.barRadiusPx = 8;
      var chart = ( await this.rowsDAO(x).select(bar.createSink()) ).chart_;
      x.test(chart.barRadiusPx === 8 && chart.gradient === true, 'Bar look: Bar Corner Radius 8 beats Vivid\'s 4, and the untouched Gradient Fill follows Vivid');
    },

    function testOldPoints(x) {
      // Line charts saved with Show Points off keep drawing no dots, and no
      // dot on hover either.
      var old = foam.json.parseString('{"class":"foam.core.reflow.dashboard.DashboardLineChartDAOAgent","showPoints":false}', x);
      x.test(old.displaySink.pointDisplay === this.PointDisplay.NEVER, 'Old flow: Show Points off reads as Points Never. Got ' + old.displaySink.pointDisplay.name);
      var plain = foam.json.parseString('{"class":"foam.core.reflow.dashboard.DashboardLineChartDAOAgent"}', x);
      x.test(plain.displaySink.pointDisplay === this.PointDisplay.ALWAYS && ! plain.displaySink.hasOwnProperty('pointDisplay'),
        'Old flow: a line chart saved without Points shows them always, and saves no Points value');
    },

    function testLookFieldsShown(x) {
      // Bar Corner Radius shows only where bars are drawn, Gradient Fill only
      // where bars or areas are; anywhere else they would change nothing.
      var shown = function(name, prop) {
        var cls = foam.lookup('foam.core.reflow.dashboard.Dashboard' + name + 'Sink');
        var s = cls.getAxiomsByClass(foam.layout.SectionAxiom).find(function(s) { return ( s.properties || [] ).indexOf(prop) !== -1; });
        return !! s && s.isAvailable();
      };
      var BARS  = [ 'Bar', 'StackedBar', 'Histogram', 'Waterfall', 'Combo', 'RangeBar' ];
      var LINES = [ 'Line', 'MultiLine' ];
      var OTHER = [ 'Pie', 'Calendar', 'Scatter', 'Bubble', 'Candlestick', 'Radar', 'Heatmap', 'Sunburst', 'Funnel', 'BoxPlot',
        'Treemap', 'PolarArea', 'Gauge', 'Bullet', 'Sankey' ];
      var wrong = [];
      BARS.forEach(function(n) { if ( ! shown(n, 'barRadiusPx') || ! shown(n, 'gradient') ) wrong.push(n); });
      LINES.forEach(function(n) { if ( shown(n, 'barRadiusPx') || ! shown(n, 'gradient') || ! shown(n, 'pointDisplay') ) wrong.push(n); });
      OTHER.forEach(function(n) { if ( shown(n, 'barRadiusPx') || shown(n, 'gradient') ) wrong.push(n); });
      x.test(wrong.length === 0, 'Fields: bar charts show Bar Corner Radius and Gradient Fill, line charts Gradient Fill and Points, others neither. Wrong on: ' + ( wrong.join(', ') || 'none' ));
      x.test(! shown('Line', 'tooltipMode') && shown('MultiLine', 'tooltipMode'),
        'Fields: Tooltip Shows is on the multi-line form only; a single line has one value to list');
    },

    function testGradientShown(x) {
      // Only a shaded area takes a gradient, and stacked bands keep one flat
      // color, so Gradient Fill shows when Fill Area is on and Stacked is off.
      var RW = foam.u2.DisplayMode.RW, HIDDEN = foam.u2.DisplayMode.HIDDEN;
      var s  = foam.lookup('foam.core.reflow.dashboard.DashboardMultiLineSink').create({}, x);
      var seen = [ this.mode(s, s.GRADIENT) ];
      s.fill = true;
      seen.push(this.mode(s, s.GRADIENT));
      s.stacked = true;
      seen.push(this.mode(s, s.GRADIENT));
      x.test(seen[0] === HIDDEN && seen[1] === RW && seen[2] === HIDDEN,
        'Fields: Gradient Fill is hidden without Fill Area, shown with it, hidden again when Stacked. Got ' + seen.map(function(m) { return m.name; }).join(', '));
    },

    function testStyleKeys(x) {
      // A style names each value by its ChartView property, and the form
      // field has the same name, except Line Tension, which saved flows
      // already store as tension. A key with no property or field would set
      // nothing.
      var FIELD = { lineTension: 'tension' };
      var V     = foam.u2.chart.ChartView;
      var sinks = [ 'MultiLine', 'Bar' ].map(function(n) { return foam.lookup('foam.core.reflow.dashboard.Dashboard' + n + 'Sink'); });
      var keys  = Object.keys(this.ChartStyle.BASE);
      var wrong = keys.filter(function(k) {
        return ! foam.lang.Property.isInstance(V.getAxiomByName(k)) ||
          ! sinks.some(function(s) { return foam.lang.Property.isInstance(s.getAxiomByName(FIELD[k] || k)); });
      });
      this.ChartStyle.VALUES.forEach(function(st) {
        Object.keys(st.defaults || {}).forEach(function(k) { if ( keys.indexOf(k) === -1 ) wrong.push(st.name + '.' + k); });
      });
      x.test(wrong.length === 0, 'Style keys: every look value is a chart property and a form field, and every style sets only those. Wrong: ' + ( wrong.join(', ') || 'none' ));
    }
  ]
});
