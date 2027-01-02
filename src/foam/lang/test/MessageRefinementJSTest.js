/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.lang.test',
  name: 'MessageRefinementJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `A refinement can change a message of a class that is already
    built, and the rest of that refinement is installed too.`,

  methods: [
    function runTest(x) {
      foam.CLASS({
        package: 'foam.lang.test',
        name: 'RefinedMessage',
        messages: [ { name: 'TITLE', message: 'Old' } ],
        properties: [ 'first' ]
      });

      // Creating one builds the class, so the refinement below is installed at once.
      var made = foam.lang.test.RefinedMessage.create();
      x.test(made.TITLE === 'Old', 'before the refinement: ' + made.TITLE);

      var thrown = 'nothing';
      try {
        foam.CLASS({
          package: 'foam.lang.test',
          name: 'RefinedMessageRefinement',
          refines: 'foam.lang.test.RefinedMessage',
          messages: [ { name: 'TITLE', message: 'New' } ],
          properties: [ { class: 'String', name: 'second', value: 'two' } ]
        });
      } catch (e) {
        thrown = e.message || e;
      }

      var later = foam.lang.test.RefinedMessage.create();
      x.test(thrown === 'nothing', 'the refinement throws: ' + thrown);
      x.test(foam.lang.test.RefinedMessage.TITLE === 'New', 'on the class: ' + foam.lang.test.RefinedMessage.TITLE);
      x.test(later.TITLE === 'New' && made.TITLE === 'New', 'on a new object and on one made before: ' + later.TITLE + ', ' + made.TITLE);
      x.test(later.second === 'two', 'a property of the same refinement: ' + later.second);
    }
  ]
});
