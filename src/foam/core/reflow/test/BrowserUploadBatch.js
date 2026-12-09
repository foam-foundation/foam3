/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.reflow.test',
  name: 'BrowserUploadBatch',

  documentation: `Builds an UploadAgent the way a browser sends one (UploadAgent.compressData): the
    rows as a JSON array, gzipped and base64 encoded in compressed. A test that sets data directly
    skips the server-side decode, which is where a row class only the submitter's context can
    resolve has to be found.`,

  javaImports: [
    'foam.core.reflow.UploadAgent',
    'foam.lang.FObject',
    'foam.lang.X',
    'foam.lib.formatter.JSONFObjectFormatter',
    'java.io.ByteArrayOutputStream',
    'java.util.Base64',
    'java.util.zip.GZIPOutputStream'
  ],

  javaCode: `
    /** The rows as the JSON array a browser compresses, each with its class key. */
    public static String json(X x, FObject[] rows) {
      StringBuilder json = new StringBuilder("[");
      for ( int i = 0 ; i < rows.length ; i++ ) {
        JSONFObjectFormatter f = new JSONFObjectFormatter(x);
        f.output(rows[i]);
        if ( i > 0 ) json.append(',');
        json.append(f.builder());
      }
      return json.append(']').toString();
    }

    /** A batch for daoKey carrying this JSON array of rows in compressed. */
    public static UploadAgent agent(String daoKey, String json) {
      try {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try ( GZIPOutputStream gz = new GZIPOutputStream(bytes) ) {
          gz.write(json.getBytes("UTF-8"));
        }
        UploadAgent agent = new UploadAgent();
        agent.setDaoKey(daoKey);
        agent.setCompressed(Base64.getEncoder().encodeToString(bytes.toByteArray()));
        return agent;
      } catch ( java.io.IOException e ) {
        throw new RuntimeException(e);
      }
    }

    /** A batch for daoKey carrying these rows in compressed. */
    public static UploadAgent agent(X x, String daoKey, FObject[] rows) {
      return agent(daoKey, json(x, rows));
    }
  `
});
