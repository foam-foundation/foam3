foam.POM({
  name: 'dashboard-test',
  files: [
    { name: 'DashboardAgentShimTest',     flags: 'js&test|java&test' },
    { name: 'DashboardAgentJsonTest',     flags: 'js&test|java&test' },
    { name: 'DashboardAgentBaselineTest', flags: 'js&test|java&test' },
    { name: 'DashboardChartFieldTest',    flags: 'js&test|java&test' },
    { name: 'DashboardChartRenderTest',   flags: 'js&test|java&test' },
    { name: 'DashboardChartPaletteStyleTest', flags: 'js&test|java&test' },
    { name: 'DashboardChartLookTest',     flags: 'js&test|java&test' }
  ]
});
