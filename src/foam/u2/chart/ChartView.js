/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.chart',
  name: 'ChartView',
  extends: 'foam.u2.View',

  documentation: `
    Base for the SVG charts. It fills its parent, places the legend on the
    chosen side, and hands the space that is left to drawChart(svg, w, h),
    which each chart type implements. It redraws when the data changes, when
    the parent resizes and when a legend click hides a series.

    labels name the categories, and each of datasets (a Dataset) is one
    series with one value per label. Colours arrive already resolved
    (a theme token such as $primary400 turned into its hex value) and are
    written as SVG attributes. Text, grid and axis colours come from CSS
    tokens, so they follow a light or dark theme switch.

    chartPalette (a ChartPalette) picks the default colours and chartStyle (a
    ChartStyle) the drawing style, each on its own. A chart type reads them
    through defaultColor, fillFor, startBar and styled, so a new palette or
    style needs no change in any chart.
  `,

  requires: [
    'foam.u2.chart.ChartLegend',
    'foam.u2.chart.Dataset',
    'foam.u2.chart.LegendPosition',
    'foam.u2.chart.PointDisplay',
    'foam.u2.chart.PointStyle',
    'foam.u2.chart.SVGPath',
    'foam.u2.chart.TooltipMode'
  ],

  constants: [
    {
      name: 'MAX_DECIMALS',
      documentation: 'Most digits a tooltip shows after the point: an average of 321.1333 reads 321.13.',
      value: 2
    },
    {
      name: 'GRADIENT_END_OPACITY',
      documentation: 'How solid a gradient fill is at its base, against 1 at its tip: 0.55 still reads as the series colour.',
      value: 0.55
    },
    {
      name: 'HOLLOW_FILL',
      documentation: 'Theme token for the inside of a hollow dot: the card behind the chart, so the line seems to pass behind the ring.',
      value: '$white'
    },
    {
      name: 'LOOK_DEFAULTS',
      documentation: `
        Each look property's value when the chart's style gives none: the
        look every chart had before styles. A dashboard chart form starts its
        own look fields from the same values.
      `,
      value: {
        barRadiusPx:  0,
        gradient:     false,
        areaOpacity:  0.25,
        lineWidth:    2,
        lineTension:  0,
        pointRadius:  3,
        pointStyle:   'CIRCLE',
        pointDisplay: 'ALWAYS',
        hollowPoints: false,
        pointBorderWidth: 2,
        tooltipMode:  'INDEX'
      }
    },
    {
      name: 'LINE_LOOK',
      documentation: `
        Which chart look property fills which LineDataset option when the
        dataset leaves it unset: the chart's lineWidth becomes a line's
        borderWidth.
      `,
      value: {
        tension:      'lineTension',
        borderWidth:  'lineWidth',
        pointRadius:  'pointRadius',
        pointStyle:   'pointStyle',
        pointDisplay: 'pointDisplay',
        hollowPoints: 'hollowPoints',
        pointBorderWidth: 'pointBorderWidth'
      }
    },
    {
      name: 'TOOLTIP_OFFSET_PX',
      documentation: 'How far the tooltip sits from the pointer, right and below, so it never covers what is hovered.',
      value: 14
    },
    {
      name: 'MIN_PLOT_PX',
      documentation: 'Smallest plot, either way, worth drawing; a chart in a collapsed card draws nothing until it opens.',
      value: 20
    },
    {
      name: 'DEFAULT_FONT_PX',
      documentation: 'Label font size before the chart is on the page and its CSS can be read.',
      value: 12
    },
    {
      name: 'ANIMATION_END_MS',
      documentation: 'Wait past animationDuration before dropping the animation, so the last frame is not cut.',
      value: 100
    }
  ],

  css: `
    << {
      /* The chart takes the width its container gives it and never asks for
         more: without this a legend label that gets shorter after a click
         narrows the card around it, the chart redraws at the new width, and
         dashboard cards in one row shift back and forth. */
      contain: inline-size;
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      min-width: 0;
      min-height: 0;
      font-size: 1.2rem;
    }
    <<legend-bottom { flex-direction: column-reverse; }
    <<legend-left   { flex-direction: row; }
    <<legend-right  { flex-direction: row-reverse; }
    /* A legend above or below the plot keeps at most a third of the height
       and scrolls past that, so 30 series still leave room to draw: without
       the cap their legend filled the chart and the plot was 20 px tall. */
    <<legend { flex: none; padding: 0.4rem 0.8rem; box-sizing: border-box; max-height: 33%; overflow-y: auto; }
    <<legend-left <<legend, <<legend-right <<legend { max-height: 100%; }
    <<plot { position: relative; flex: 1; min-width: 0; min-height: 0; }
    <<plot > svg { position: absolute; top: 0; left: 0; overflow: visible; }

    <<text       { fill: $textSecondary; font-size: 1.2rem; }
    <<axis-title { fill: $textSecondary; font-size: 1.2rem; font-weight: $font-medium; }
    <<grid       { stroke: $borderLight; stroke-width: 1; shape-rendering: crispEdges; }
    <<axis       { stroke: $borderDefault; stroke-width: 1; shape-rendering: crispEdges; }
    <<guide      { stroke: $borderDefault; stroke-width: 1; stroke-dasharray: 3 3; pointer-events: none; }

    <<tooltip {
      position: absolute;
      z-index: 2;
      pointer-events: none;
      min-width: 8rem;
      padding: 0.6rem 0.8rem;
      border: 1px solid $borderLight;
      border-radius: 0.4rem;
      background: $backgroundDefault;
      box-shadow: $shadow-md;
      color: $textDefault;
      font-size: 1.2rem;
      white-space: nowrap;
    }
    <<tooltip-title  { font-weight: $font-medium; margin-bottom: 0.2rem; }
    <<tooltip-row    { display: flex; align-items: center; gap: 0.6rem; line-height: 1.8rem; }
    <<tooltip-swatch { flex: none; width: 1rem; height: 1rem; border-radius: 0.2rem; }
    <<tooltip-footer { margin-top: 0.4rem; padding-top: 0.4rem; border-top: 1px solid $borderLight; font-weight: $font-medium; }

    /* The root carries the animation length inline; marks pick it up here. */
    <<animated * { animation-duration: inherit; }
  `,

  messages: [
    { name: 'SUM_LABEL', message: 'Sum' },
    { name: 'NO_DATA', message: 'No data available' },
    { name: 'COUNT_LABEL', message: 'Count' },
    { name: 'MAX_OF_LABEL', message: 'Max of' },
    { name: 'MIN_OF_LABEL', message: 'Min of' },
    { name: 'AVERAGE_OF_LABEL', message: 'Average of' }
  ],

  properties: [
    {
      class: 'Array',
      name: 'labels',
      documentation: 'The category names, in order: one per bar, slice or category point.'
    },
    {
      class: 'FObjectArray',
      of: 'foam.u2.chart.Dataset',
      name: 'datasets',
      documentation: 'The series. A plain object such as { label, data } adapts to a Dataset.'
    },
    { class: 'Boolean', name: 'showLegend', value: true },
    {
      class: 'Enum',
      of: 'foam.u2.chart.LegendPosition',
      name: 'legendPosition',
      value: 'TOP',
      documentation: 'Which side of the chart the legend sits on. A name such as \'left\' adapts to its value.'
    },
    {
      class: 'Boolean',
      name: 'legendClickable',
      value: true,
      documentation: 'Whether clicking a legend entry hides and shows its series.'
    },
    {
      class: 'Enum',
      of: 'foam.u2.chart.ChartPalette',
      name: 'chartPalette',
      value: 'CLASSIC',
      documentation: 'The colours a series takes when the caller sets none.'
    },
    {
      class: 'Enum',
      of: 'foam.u2.chart.ChartStyle',
      name: 'chartStyle',
      value: 'CLASSIC',
      documentation: `
        A preset for the look properties below: each one takes the style's
        value until it is set. Classic sets none of them.
      `
    },
    // The look properties. Each follows chartStyle until it is set, so a
    // chart can take Vivid and still turn its gradient off. A style that
    // gives no value leaves LOOK_DEFAULTS.
    {
      class: 'Int',
      name: 'barRadiusPx',
      expression: function(chartStyle) { return chartStyle.lookValue('barRadiusPx', this.LOOK_DEFAULTS.barRadiusPx); },
      documentation: 'Corner radius of a bar\'s tip, in pixels; segments inside a stack stay square so they meet without gaps.'
    },
    {
      class: 'Boolean',
      name: 'gradient',
      expression: function(chartStyle) { return chartStyle.lookValue('gradient', this.LOOK_DEFAULTS.gradient); },
      documentation: 'Fill bars and areas with their colour fading toward the base, instead of one flat colour.'
    },
    {
      class: 'Float',
      name: 'areaOpacity',
      expression: function(chartStyle) { return chartStyle.lookValue('areaOpacity', this.LOOK_DEFAULTS.areaOpacity); },
      documentation: 'How solid the shaded area under a filled line is: 0.25 lets the grid show through.'
    },
    {
      class: 'Float',
      name: 'lineWidth',
      expression: function(chartStyle) { return chartStyle.lookValue('lineWidth', this.LOOK_DEFAULTS.lineWidth); },
      documentation: 'Line thickness, in pixels, for a line whose LineDataset sets no borderWidth.'
    },
    {
      class: 'Float',
      name: 'lineTension',
      expression: function(chartStyle) { return chartStyle.lookValue('lineTension', this.LOOK_DEFAULTS.lineTension); },
      documentation: 'How much a line bends through its points, for a LineDataset that sets no tension: 0 is straight, 0.4 a smooth curve.'
    },
    {
      class: 'Float',
      name: 'pointRadius',
      expression: function(chartStyle) { return chartStyle.lookValue('pointRadius', this.LOOK_DEFAULTS.pointRadius); },
      documentation: 'Radius of a line\'s dots, in pixels, for a LineDataset that sets none; 0 draws no dots.'
    },
    {
      class: 'Enum',
      of: 'foam.u2.chart.PointStyle',
      name: 'pointStyle',
      // A style names the shape, such as 'SQUARE', as its map holds plain values.
      expression: function(chartStyle) { return this.PointStyle[chartStyle.lookValue('pointStyle', this.LOOK_DEFAULTS.pointStyle)]; },
      documentation: 'The shape of a line\'s dots, for a LineDataset that sets none.'
    },
    {
      class: 'Enum',
      of: 'foam.u2.chart.PointDisplay',
      name: 'pointDisplay',
      expression: function(chartStyle) { return this.PointDisplay[chartStyle.lookValue('pointDisplay', this.LOOK_DEFAULTS.pointDisplay)]; },
      documentation: 'When a line shows its dots: always, only on the hovered point, or never.'
    },
    {
      class: 'Boolean',
      name: 'hollowPoints',
      expression: function(chartStyle) { return chartStyle.lookValue('hollowPoints', this.LOOK_DEFAULTS.hollowPoints); },
      documentation: 'Draw a line\'s dots as rings in the line\'s colour, for a LineDataset that sets nothing.'
    },
    {
      class: 'Float',
      name: 'pointBorderWidth',
      expression: function(chartStyle) { return chartStyle.lookValue('pointBorderWidth', this.LOOK_DEFAULTS.pointBorderWidth); },
      documentation: 'Width, in pixels, of the ring of a hollow dot, for a LineDataset that sets none.'
    },
    {
      class: 'Enum',
      of: 'foam.u2.chart.TooltipMode',
      name: 'tooltipMode',
      expression: function(chartStyle) { return this.TooltipMode[chartStyle.lookValue('tooltipMode', this.LOOK_DEFAULTS.tooltipMode)]; },
      documentation: 'Which lines a line chart\'s tooltip lists: every line at the hovered x, or only the nearest one.'
    },
    { class: 'Boolean', name: 'showTooltips', value: true },
    {
      class: 'Boolean',
      name: 'showTooltipSum',
      documentation: 'End the tooltip with a "Sum:" line adding up the values it lists.'
    },
    { class: 'Boolean', name: 'animate', value: true },
    {
      class: 'Int',
      name: 'animationDuration',
      value: 1000,
      documentation: 'How long, in milliseconds, the marks take to grow in on the first draw.'
    },
    {
      class: 'Array',
      name: 'hidden_',
      documentation: 'hidden_[i] is true while legend entry i is switched off.'
    },
    {
      name: 'size_',
      documentation: 'The plot box { w, h } in pixels, read from a ResizeObserver.'
    },
    {
      name: 'tooltip_',
      documentation: 'The floating tooltip element.'
    },
    {
      name: 'gradients_',
      documentation: 'The gradients the current drawing holds: { defs, ids } with ids[key] the id of one already written.'
    },
    {
      name: 'measureCtx_',
      documentation: 'An offscreen canvas context, used only to measure label widths.'
    }
  ],

  methods: [
    function render() {
      var self = this;
      this
        .addClass()
        .addClass(this.myClass('legend-' + this.legendPosition.name.toLowerCase()))
        .callIf(this.animate, function() {
          this.addClass(self.myClass('animated')).style({ animationDuration: self.animationDuration + 'ms' });
          // Animate only the first draw: a resize or a legend click later
          // redraws the marks, and growing them in again would flicker.
          setTimeout(function() { self.removeClass(self.myClass('animated')); }, self.animationDuration + self.ANIMATION_END_MS);
        })
        .add(this.dynamic(function(showLegend, labels, datasets, hidden_) {
          if ( ! showLegend ) return;
          var vertical = self.legendPosition.vertical;
          this.start(self.ChartLegend, {
            items:     self.legendItems(),
            vertical:  vertical,
            clickable: self.legendClickable,
            onToggle:  self.toggleSeries,
            onHover:   self.onLegendHover
          })
            .addClass(self.myClass('legend'))
            .call(function() { self.styleLegend(this, vertical); })
          .end();
        }))
        .start()
          .addClass(this.myClass('plot'))
          .resizeObserver(function(entries) {
            var r = entries[0].contentRect;
            var w = Math.floor(r.width), h = Math.floor(r.height);
            if ( ! self.size_ || self.size_.w !== w || self.size_.h !== h ) self.size_ = { w: w, h: h };
          })
          .add(this.dynamic(function(labels, datasets, hidden_, size_) {
            if ( ! size_ || size_.w < self.MIN_PLOT_PX || size_.h < self.MIN_PLOT_PX ) return;
            self.gradients_ = null;
            this.start('svg')
              .attrs({ width: size_.w, height: size_.h, role: 'img' })
              .on('mouseleave', self.hideTooltip)
              .call(function() { self.drawChart(this, size_.w, size_.h); })
            .end();
          }))
        .end()
        .start(null, null, this.tooltip_$).addClass(this.myClass('tooltip')).hide().end();
    },

    function drawChart(svg, w, h) {
      /* Draw the marks into svg, which is w by h pixels. Each chart type overrides this. */
    },

    function styleLegend(legend, vertical) {
      /* Hook for a chart type to size its legend, e.g. give a side legend a min and max width. */
    },

    function legendItems() {
      // One entry per dataset. A chart with one entry per value overrides this.
      var self = this;
      return this.datasets.map(function(ds, i) {
        return { label: ds.label || '', color: self.seriesColor(i), hidden: !! self.hidden_[i] };
      });
    },

    function isHidden(i) { return !! this.hidden_[i]; },

    function seriesColor(i, opt_index) {
      // A dataset's colour: its backgroundColor, a per-value array of them
      // (opt_index picks one), or a default from the palette.
      var ds = this.datasets[i] || this.Dataset.create();
      var c  = ds.borderColor || ds.backgroundColor;
      if ( Array.isArray(ds.backgroundColor) && ds.backgroundColor.length ) {
        c = ds.backgroundColor[( opt_index || 0 ) % ds.backgroundColor.length];
      }
      return c || this.defaultColor(i);
    },

    function valueColor(j) {
      // A chart with one colour per value (a pie slice, a funnel step) colours
      // value j from the first dataset's colours in turn, then from the palette:
      // three colours and five slices give colours 0, 1, 2, 0, 1.
      var bg = this.datasets[0] && this.datasets[0].backgroundColor;
      if ( Array.isArray(bg) && bg.length ) return bg[j % bg.length];
      return this.defaultColor(j);
    },

    function defaultColor(i) {
      var colors = this.chartPalette.colors;
      return foam.CSS.returnTokenValue(colors[i % colors.length], this.cls_, this.__subContext__);
    },

    function fillFor(parent, color, opt_horizontal, opt_negative) {
      // The fill of a bar or an area in color. With a gradient style it is a
      // url(#id) to a gradient that fades from color at the tip toward the
      // base: top to bottom for an upright bar, right to left for a
      // horizontal one, and the other way for a bar below zero, whose tip is
      // at the bottom or the left. One gradient per colour and direction is
      // written into a <defs> in parent. The id carries the chart's $UID: two
      // charts on a page each get their own, otherwise the second would
      // paint with the first one's gradient.
      if ( ! this.gradient ) return color;
      var key = color + ( opt_horizontal ? '|h' : '|v' ) + ( opt_negative ? '-' : '+' );
      if ( ! this.gradients_ ) {
        var defs = parent.start('defs');
        defs.end();
        this.gradients_ = { defs: defs, ids: {} };
      }
      var id = this.gradients_.ids[key];
      if ( ! id ) {
        id = 'foam-chart-' + this.$UID + '-g' + Object.keys(this.gradients_.ids).length;
        this.gradients_.ids[key] = id;
        this.gradients_.defs.start('linearGradient')
          .attrs(Object.assign({ id: id, x1: 0, y1: 0, x2: 0, y2: 0 }, this.gradientEnds_(opt_horizontal, opt_negative)))
          .start('stop').attrs({ offset: 0, 'stop-color': color }).end()
          .start('stop').attrs({ offset: 1, 'stop-color': color, 'stop-opacity': this.GRADIENT_END_OPACITY }).end()
        .end();
      }
      return 'url(#' + id + ')';
    },

    function gradientEnds_(horizontal, negative) {
      // Where a gradient starts (the solid tip) and ends (the faded base), as
      // fractions of the shape's box: an upright bar is solid at the top.
      if ( horizontal ) return negative ? { x1: 0, x2: 1 } : { x1: 1, x2: 0 };
      return negative ? { y1: 1, y2: 0 } : { y1: 0, y2: 1 };
    },

    function startBar(parent, r, color, opt) {
      // Starts a bar at r ({ x, y, width, height }) in color inside parent
      // and returns it, so the caller adds its class and ends it. Under a
      // style with rounded bars only the tip is rounded: a bar standing on
      // the axis keeps square feet. A floating bar, which has no base, rounds
      // both ends, and a segment of a stack stays square so its neighbours
      // meet without gaps. The radius never passes half the bar, so a 3-pixel
      // bar is a pill, not a blot. A square bar stays a <rect>. opt holds
      // horizontal, stacked, negative (a bar below zero, whose tip is at the
      // bottom or the left) and floating, each false if left out.
      opt = opt || {};
      var fill   = this.fillFor(parent, color, opt.horizontal, opt.negative);
      var radius = opt.stacked ? 0 : Math.min(this.barRadiusPx, r.width / 2, r.height / 2);
      if ( ! ( radius > 0 ) ) return parent.start('rect').attrs(Object.assign({ fill: fill }, r));
      // Which corners round, clockwise from the top left.
      var corners = opt.floating ? [ 1, 1, 1, 1 ] :
        opt.horizontal ? ( opt.negative ? [ 1, 0, 0, 1 ] : [ 0, 1, 1, 0 ] ) :
                         ( opt.negative ? [ 0, 0, 1, 1 ] : [ 1, 1, 0, 0 ] );
      return parent.start('path').attrs({ fill: fill, d: this.barPath_(r, corners.map(function(c) { return c * radius; })).toString() });
    },

    function barPath_(r, c) {
      // The outline of r with corner radii c, clockwise from the top left; a
      // 0 radius leaves that corner square.
      var x = r.x, y = r.y, w = r.width, h = r.height;
      var p = this.SVGPath.create().moveTo(x + c[0], y).lineTo(x + w - c[1], y);
      if ( c[1] ) p.arcTo(c[1], false, true, x + w, y + c[1]);
      p.lineTo(x + w, y + h - c[2]);
      if ( c[2] ) p.arcTo(c[2], false, true, x + w - c[2], y + h);
      p.lineTo(x + c[3], y + h);
      if ( c[3] ) p.arcTo(c[3], false, true, x, y + h - c[3]);
      p.lineTo(x, y + c[0]);
      if ( c[0] ) p.arcTo(c[0], false, true, x + c[0], y);
      return p.close();
    },

    function styled(ds) {
      // ds with the chart's look (lineWidth, lineTension, the dot options)
      // for each option its caller left unset. A caller's tension: 0 stays
      // straight under a smooth style. ds itself comes back when the chart
      // changes nothing, otherwise a shallow copy, which shares the data
      // array: this runs on every redraw.
      var out = ds;
      for ( var key in this.LINE_LOOK ) {
        if ( ! ds.cls_.getAxiomByName(key) || ds.hasOwnProperty(key) ) continue;
        var v = this[this.LINE_LOOK[key]];
        if ( v === ds[key] ) continue;
        if ( out === ds ) out = ds.shallowClone();
        out[key] = v;
      }
      return out;
    },

    function drawPoint(parent, x, y, r, color, ds) {
      // Starts the dot of a point at x, y with radius r in parent and
      // returns it for the caller to end. ds, a styled LineDataset, picks the
      // shape (pointStyle) and whether it is hollow: a hollow dot is a ring
      // of pointBorderWidth in color around the card's colour.
      if ( ! ds.hollowPoints ) return ds.pointStyle.draw(parent, x, y, r, color);
      var inside = foam.CSS.returnTokenValue(this.HOLLOW_FILL, this.cls_, this.__subContext__);
      return ds.pointStyle.draw(parent, x, y, r, inside, color, ds.pointBorderWidth);
    },

    function textWidth(s) {
      // Width in pixels of s in the chart's label font, so axes can leave
      // room for "1,000,000" but not for "0".
      if ( ! this.measureCtx_ ) {
        this.measureCtx_ = this.document.createElement('canvas').getContext('2d');
      }
      var cs = this.computedStyle_();
      this.measureCtx_.font = cs ? cs.fontSize + ' ' + cs.fontFamily : this.DEFAULT_FONT_PX + 'px sans-serif';
      // A canvas measure leaves out the page's letter-spacing, which a theme
      // can set (0.196px a character in one): a 17-character label then
      // measured 102px but drew 106px wide and ran past the chart's edge.
      // getComputedStyle gives letter-spacing in px, or "normal" for none.
      s = String(s);
      var spacing = cs ? parseFloat(cs.letterSpacing) || 0 : 0;
      return this.measureCtx_.measureText(s).width + spacing * s.length;
    },

    function fontPx() {
      var cs = this.computedStyle_();
      return cs && parseFloat(cs.fontSize) || this.DEFAULT_FONT_PX;
    },

    function computedStyle_() {
      // The chart's font, once it is on the page; before that, null.
      var el = this.element_;
      return el ? el.ownerDocument.defaultView.getComputedStyle(el) : null;
    },

    function truncate(s, maxPx) {
      // "Monthly Subscription Renewals by Region" -> "Monthly Subscription Re…" at 120 px.
      s = String(s);
      if ( this.textWidth(s) <= maxPx ) return s;
      var lo = 0, hi = s.length;
      while ( lo < hi ) {
        var mid = Math.ceil(( lo + hi ) / 2);
        if ( this.textWidth(s.slice(0, mid) + '…') <= maxPx ) lo = mid; else hi = mid - 1;
      }
      return s.slice(0, lo) + '…';
    },

    function formatValue(v) {
      return v == null ? '' : Number(v).toLocaleString(foam.locale, { maximumFractionDigits: this.MAX_DECIMALS });
    },

    function sumLine(values) {
      var sum = values.reduce(function(a, v) { return a + ( Number(v) || 0 ); }, 0);
      return this.SUM_LABEL + ': ' + this.formatValue(sum);
    },

    function showTooltip(evt, title, rows, opt_footer) {
      // rows: [{ color, label, value }]. The box follows the pointer and
      // flips to its left near the right edge so it never leaves the chart.
      if ( ! this.showTooltips || ! this.tooltip_ ) return;
      var self = this;
      var tip  = this.tooltip_;
      tip.removeAllChildren();
      tip
        .callIf(title !== undefined && title !== '', function() {
          this.start().addClass(self.myClass('tooltip-title')).add(String(title)).end();
        })
        .forEach(rows, function(r) {
          this.start().addClass(self.myClass('tooltip-row'))
            .callIf(r.color, function() {
              this.start().addClass(self.myClass('tooltip-swatch')).style({ background: r.color }).end();
            })
            .add(r.label ? r.label + ': ' + r.value : r.value)
          .end();
        })
        .callIf(opt_footer, function() {
          this.start().addClass(self.myClass('tooltip-footer')).add(opt_footer).end();
        });
      tip.show();

      var box = this.element_.getBoundingClientRect();
      var gap = this.TOOLTIP_OFFSET_PX;
      var x   = evt.clientX - box.left + gap;
      var y   = evt.clientY - box.top + gap;
      var tw  = tip.element_.offsetWidth;
      var th  = tip.element_.offsetHeight;
      if ( x + tw > box.width ) x = Math.max(0, evt.clientX - box.left - tw - gap);
      if ( y + th > box.height ) y = Math.max(0, evt.clientY - box.top - th - gap);
      tip.style({ left: x + 'px', top: y + 'px' });
    }
  ],

  listeners: [
    function hideTooltip() {
      if ( this.tooltip_ ) this.tooltip_.hide();
    },

    function toggleSeries(i) {
      var h = this.hidden_.slice();
      h[i] = ! h[i];
      this.hidden_ = h;
    },

    function onLegendHover(i, evt) {
      /* Called with (index, event) while a legend entry is hovered, and index -1 when it is left. */
    }
  ]
});
