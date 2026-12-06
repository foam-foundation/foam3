/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.lang.test',
  name: 'MapPropertyHolder',

  documentation: 'One Map property, for MapPropertyCompareTest.',

  properties: [
    {
      class: 'Map',
      name: 'values'
    }
  ]
});

foam.CLASS({
  package: 'foam.lang.test',
  name: 'MapPropertyCompareTest',
  extends: 'foam.core.test.Test',

  documentation: `
    A Map property's values may hold the same number as different classes: code puts an
    Integer, and the JSON parser reads every whole number back as a Long. Comparing the two
    objects, as LastModifiedByAwareDAO does on every put, used to throw ClassCastException
    from Integer.compareTo(Long). Numbers in a map now compare by value.
  `,

  javaImports: [
    'java.util.HashMap',
    'java.util.Map'
  ],

  methods: [
    {
      name: 'runTest',
      javaCode: `
        MapPropertyHolder asBuilt  = holder(Integer.valueOf(120));
        MapPropertyHolder readBack = holder(Long.valueOf(120));
        MapPropertyHolder later    = holder(Long.valueOf(121));

        int same = 1;
        try {
          same = asBuilt.compareTo(readBack);
        } catch ( ClassCastException e ) {
          test(false, "comparing Integer 120 with Long 120 threw: " + e.getMessage());
        }
        test(same == 0, "a map holding Integer 120 compares equal to one holding Long 120");
        test(asBuilt.equals(readBack), "the two objects are equal, so a put of the read-back copy is not a change");
        test(asBuilt.compareTo(later) < 0, "Integer 120 still compares below Long 121");
      `
    },
    {
      name: 'holder',
      type: 'foam.lang.test.MapPropertyHolder',
      args: 'Object limit',
      javaCode: `
        Map<String, Object> values = new HashMap<>();
        values.put("deadline", "2026-12-06 00:00 UTC");
        values.put("limit", limit);
        MapPropertyHolder h = new MapPropertyHolder();
        h.setValues(values);
        return h;
      `
    }
  ]
});
