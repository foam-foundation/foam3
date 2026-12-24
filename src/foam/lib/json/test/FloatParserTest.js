/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.lib.json.test',
  name: 'FloatParserTest',
  extends: 'foam.core.test.Test',

  documentation: `
    Every Float that Java writes is read back. Java writes a Float under 0.001
    with a negative exponent, 5.0E-4, so a parser that stops at the minus sign
    loses the journal line that holds it.
  `,

  javaImports: [
    'foam.core.test.StockSnapshot',
    'foam.dao.DAO',
    'foam.dao.java.JDAO',
    'foam.lib.json.FloatParser',
    'foam.lib.parse.PStream',
    'foam.lib.parse.ParserContextImpl',
    'foam.lib.parse.StringPStream'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        float[] values = { 0f, -0f, 0.5f, -1.14f, 0.001f, 5.0E-4f, -9.765625E-4f, 1.0E8f, Float.MIN_VALUE, Float.MAX_VALUE };
        for ( float value : values ) reads(String.valueOf(value), value, "");

        reads("5e-4", 5e-4f, "");
        reads("1.5E+3", 1500f, "");
        reads("5.0E-4,", 5e-4f, ",");
        reads("2-1", 2f, "-1");

        journal(x);
      `
    },
    {
      name: 'reads',
      documentation: 'The text is read as value, and the parser stops before rest.',
      args: 'String text, Float value, String rest',
      javaCode: `
        String said;
        try {
          PStream ps   = FloatParser.instance().parse(new StringPStream(text), new ParserContextImpl());
          Object  got  = ps.value();
          StringBuilder left = new StringBuilder();
          for ( ; ps.valid() ; ps = ps.tail() ) left.append(ps.head());
          said = got + " then '" + left + "'";
        } catch (Throwable t) {
          said = t.toString();
        }
        test(said.equals(Float.valueOf(value) + " then '" + rest + "'"), "FloatParser: " + text + " reads as " + said);
      `
    },
    {
      name: 'journal',
      documentation: 'A row whose Float became small keeps it when the journal is read again, as at a start.',
      args: 'foam.lang.X x',
      javaCode: `
        StockSnapshot row = new StockSnapshot();
        row.setTime(new java.util.Date());
        row.setSymbol("SMALL");
        row.setPrice(0.5f);

        DAO before = new JDAO(x, StockSnapshot.getOwnClassInfo(), "floatParserTest");
        row = (StockSnapshot) before.put(row).fclone();
        row.setPrice(5.0E-4f);
        before.put(row);

        DAO           after = new JDAO(x, StockSnapshot.getOwnClassInfo(), "floatParserTest");
        StockSnapshot back  = (StockSnapshot) after.find(row);
        test(back != null && back.getPrice() == 5.0E-4f, "journal: 0.0005 is still 0.0005 after a restart: " + ( back == null ? "no row" : back.getPrice() ));
      `
    }
  ]
});
