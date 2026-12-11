/**
 * @license
 * Copyright 2025 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.parse.test',
  name: 'SimpleQueryParserTest',
  extends: 'foam.core.test.JSTest',

  requires: [ 'foam.parse.SimpleQueryParser' ],

  methods: [
    function runTest(x) {
      let testDate = (d) => {
        return new Date(Date.UTC.apply(null, d));
      };
      let testToday = (inc) => {
        let d     = new Date();
        let year  = d.getUTCFullYear();
        let month = d.getUTCMonth();
        let date  = d.getUTCDate();
        date += inc;
        return testDate([year, month, date, 12]);
      };
      let testFloatStart = (num) => {
        return num -= 0.0000000001;
      };
      let testFloatEnd = (num) => {
        return num += 0.0000000001
      }

      // String symbol tests
      x.test(this.isValidSymbol('string', "SomeString", "SomeString"), "String Test1: Simple string");
      x.test(this.isValidSymbol('string', "email@somedomain.com", "email@somedomain.com"), "String Test2: String with special characters");
      x.test(this.isValidSymbol('string', '"Quoted String"', "Quoted String"), "String Test3: Quoted string");
      x.test(this.isValidSymbol('string', '"Quoted \\" String"', 'Quoted " String'), 'String Test4: Quoted string with escaped quote');
      x.test(this.isValidSymbol('string', '"Quoted , String"', 'Quoted , String'), 'String Test5: Quoted string with comma');
      x.test(this.isValidSymbol('stringArray', 'One, Two,Three)', 'One,Two,Three'), 'String Test6: String array (One,Two,Three)');
      x.test(this.isValidSymbol('stringArray', '"One","Two","Three")', 'One,Two,Three'), 'String Test7: String array with quoted strings ( "One" , "Two" , "Three" )');

      // String properties tests
      x.test(this.isValid("firstName = SomeName", 'EQ(foam.core.auth.User.firstName, "SomeName")'), "String Test8: The name equal to the value");
      x.test(this.isValid("firstName!=SomeName", 'NEQ(foam.core.auth.User.firstName, "SomeName")'), "String Test9: The name not equal to the value");
      x.test(this.isValid("firstName CONTAINS SomeName", 'CONTAINS_IC(foam.core.auth.User.firstName, "SomeName")'), "String Test10: The name contains the value");
      x.test(this.isValid("firstName:SomeName", 'CONTAINS_IC(foam.core.auth.User.firstName, "SomeName")'), "String Test10: The name contains the value with : operator");
      x.test(this.isValid("firstName~SomeName", 'CONTAINS_IC(foam.core.auth.User.firstName, "SomeName")'), "String Test11: The name contains the value with ~ operator");
      x.test(this.isValid("firstName IN (SomeName,AnotherName)", 'IN(foam.core.auth.User.firstName, ["SomeName", "AnotherName"])'), "String Test12: The name exactly matches any of the listed values");
      x.test(this.isValid('firstName NOT IN (SomeName,AnotherName)', 'NOT(IN(foam.core.auth.User.firstName, ["SomeName", "AnotherName"]))'), 'String Test13: The name does not exactly match any of the listed values');
      x.test(this.isValid('firstName IS EMPTY', 'NOT(HAS(foam.core.auth.User.firstName))'), 'String Test14: The name is empty');
      x.test(this.isValid('firstName IS NOT EMPTY', 'HAS(foam.core.auth.User.firstName)'), 'String Test15: The name is not empty');
      x.test(this.isValid('firstName STARTS WITH 20', 'STARTS_WITH_IC(foam.core.auth.User.firstName, "20")'), 'String Test16: The name starts with the value');
      x.test(this.isValid('firstName starts with Some', 'STARTS_WITH_IC(foam.core.auth.User.firstName, "Some")'), 'String Test17: STARTS WITH ignores the case of the operator');
      x.test(this.isValid('firstName = STARTSWITH', 'EQ(foam.core.auth.User.firstName, "STARTSWITH")'), 'String Test18: A value that begins with STARTS is still a value');
      x.test(   this.evaluate('firstName STARTS WITH 20', foam.core.auth.User.create({ firstName: '200000' }, x)), 'String Test19: STARTS WITH matches a value that begins with it');
      x.test(   this.evaluate('firstName STARTS WITH some', foam.core.auth.User.create({ firstName: 'SomeName' }, x)), 'String Test20: STARTS WITH ignores the case of the value');
      x.test( ! this.evaluate('firstName STARTS WITH 20', foam.core.auth.User.create({ firstName: '002000' }, x)), 'String Test21: STARTS WITH does not match the value in the middle');
      x.test( ! this.evaluate('firstName STARTS WITH 20', foam.core.auth.User.create({ firstName: '210000' }, x)), 'String Test22: STARTS WITH does not match a different prefix');
      x.test( ! this.evaluate('firstName STARTS WITH 20', foam.core.auth.User.create({}, x)), 'String Test23: STARTS WITH does not match an empty value');

       // StringArray property tests
      x.test(this.isValid("disabledTopics IN (tag1,tag2,tag3)", 'IN(foam.core.auth.User.disabledTopics, ["tag1", "tag2", "tag3"])'), "StringArray Test1: The disabledTopics exactly matches any of the listed values");
      x.test(this.isValid('disabledTopics NOT IN (tag1,tag2,tag3)', 'NOT(IN(foam.core.auth.User.disabledTopics, ["tag1", "tag2", "tag3"]))'), 'StringArray Test2: The disabledTopics does not exactly match any of the listed values');
      x.test(this.isValid("disabledTopics = tag1", 'IN(foam.core.auth.User.disabledTopics, "tag1")'), "StringArray Test3: The disabledTopics exactly matches one value");
      x.test(this.isValid("disabledTopics HAS tag1", 'IN(foam.core.auth.User.disabledTopics, "tag1")'), "StringArray Test4: The disabledTopics exactly matches one value");
      x.test(this.isValid('disabledTopics != tag1', 'NOT(IN(foam.core.auth.User.disabledTopics, "tag1"))'), 'StringArray Test5: The disabledTopics does not exactly match one value');

      // The assertions above check the shape of the predicate. These check that it answers,
      // which is a separate question on a list-valued property: an array holding more than
      // one value used to match none of its own values.
      let taggedUser = foam.core.auth.User.create({ disabledTopics: [ 'tag1', 'tag2' ] }, x);
      x.test(   this.evaluate('disabledTopics HAS tag1', taggedUser),       'StringArray Test6: HAS matches a value the array holds');
      x.test(   this.evaluate('disabledTopics = tag2', taggedUser),         'StringArray Test7: = matches a value the array holds');
      x.test( ! this.evaluate('disabledTopics HAS tag9', taggedUser),       'StringArray Test8: HAS does not match a value the array lacks');
      x.test(   this.evaluate('disabledTopics IN (tag2,tag9)', taggedUser), 'StringArray Test9: IN matches when the array holds one of the candidates');
      x.test( ! this.evaluate('disabledTopics IN (tag8,tag9)', taggedUser), 'StringArray Test10: IN does not match when the array holds none of them');
      x.test( ! this.evaluate('disabledTopics != tag1', taggedUser),        'StringArray Test11: != is false for a value the array holds');
      x.test(   this.evaluate('disabledTopics != tag9', taggedUser),        'StringArray Test12: != is true for a value the array lacks');

      // One value inside IN (...) used to collapse to EQ, which compares the whole array.
      x.test(this.isValid('disabledTopics IN (tag1)', 'IN(foam.core.auth.User.disabledTopics, ["tag1"])'), 'StringArray Test13: IN with one value stays IN on a list');
      x.test(   this.evaluate('disabledTopics IN (tag1)', taggedUser),     'StringArray Test14: IN with one value matches a value the array holds');
      x.test( ! this.evaluate('disabledTopics IN (tag9)', taggedUser),     'StringArray Test15: IN with one value does not match a value the array lacks');
      x.test( ! this.evaluate('disabledTopics NOT IN (tag1)', taggedUser), 'StringArray Test16: NOT IN with one value is false for a value the array holds');
      x.test(   this.evaluate('disabledTopics NOT IN (tag9)', taggedUser), 'StringArray Test17: NOT IN with one value is true for a value the array lacks');
      x.test(this.isValid('firstName IN (SomeName)', 'EQ(foam.core.auth.User.firstName, "SomeName")'), 'String Test14: IN with one value collapses to EQ on a single value');

      // Float symbol tests
      // note: pick tricky float numbers to force floating point precision handling
      x.test(this.isValidSymbol('float', "1.107", "1.107", true), "Float Test1: The float is 1.107");
      x.test(this.isValidSymbol('float', "-100.6", "-100.6", true), "Float Test2: The numbers -100.600");
      x.test(this.isValidSymbol('float', "113", "113.000", true), "Float Test3: The negative number is 113.000");
      x.test(this.isValidSymbol('float', "-1130", "-1130.000", true), "Float Test4: The negative number is -1130.000");

      // Float + FObjectProperty tests
      // note: pick nice rounding numbers to avoid floating point precision issues
      x.test(this.isValid("address.longitude = 6.5", "AND(GTE(foam.core.auth.User.address.foam.core.auth.Address.longitude, " + testFloatStart(6.5) + "),LT(foam.core.auth.User.address.foam.core.auth.Address.longitude, " + testFloatEnd(6.5) + "))"), "Float Test5: Inner property equal");
      x.test(this.isValid("address.longitude!=6.5", "OR(GTE(foam.core.auth.User.address.foam.core.auth.Address.longitude, " + testFloatEnd(6.5) + "),LT(foam.core.auth.User.address.foam.core.auth.Address.longitude, " + testFloatStart(6.5) + "))"), "Float Test6: Inner property not equal to the value");
      x.test(this.isValid("address.longitude > 6.5", "GT(foam.core.auth.User.address.foam.core.auth.Address.longitude, " + testFloatEnd(6.5) + ")"), "Float Test7: Inner property greater than with spaces");
      x.test(this.isValid("address.longitude>=6.5", "GTE(foam.core.auth.User.address.foam.core.auth.Address.longitude, " + testFloatStart(6.5) + ")"), "Float Test8: Inner property greater than or equal to the value");
      x.test(this.isValid("address.longitude <= 6.5", "LTE(foam.core.auth.User.address.foam.core.auth.Address.longitude, " + testFloatEnd(6.5) + ")"), "Float Test10: Inner property less than or equal to the value");
      x.test(this.isValid("address.latitude IN RANGE (6.5, 8.5)", "AND(GTE(foam.core.auth.User.address.foam.core.auth.Address.latitude, " + testFloatStart(6.5) + "),LT(foam.core.auth.User.address.foam.core.auth.Address.latitude, " + testFloatEnd(8.5) + "))"), "Float Test11: Inner property is within range 6.5 to 8.5");
      x.test(this.isValid('address.latitude NOT IN RANGE (6.5, 8.5)', "OR(GTE(foam.core.auth.User.address.foam.core.auth.Address.latitude, " + testFloatEnd(8.5) + "),LT(foam.core.auth.User.address.foam.core.auth.Address.latitude, " + testFloatStart(6.5) + "))"), 'Float Test12: Inner property is not within range 6.5 to 8.5');

      // Float small-value precision tests — parser must preserve leading zeros after decimal
      x.test(this.isValidSymbol('float', '0.001', '0.001', true), 'Float Test13: Small float 0.001 preserves precision');

      // Float small-value IN RANGE — the user-reported bug
      x.test(this.isValid("address.latitude IN RANGE (-0.0001, 0.0001)",
        "AND(GTE(foam.core.auth.User.address.foam.core.auth.Address.latitude, " + testFloatStart(-0.0001) + "),LT(foam.core.auth.User.address.foam.core.auth.Address.latitude, " + testFloatEnd(0.0001) + "))"),
        "Float Test16: Small float IN RANGE (-0.0001, 0.0001)");
      x.test(this.isValid('address.latitude NOT IN RANGE (-0.0001, 0.0001)',
        "OR(GTE(foam.core.auth.User.address.foam.core.auth.Address.latitude, " + testFloatEnd(0.0001) + "),LT(foam.core.auth.User.address.foam.core.auth.Address.latitude, " + testFloatStart(-0.0001) + "))"),
        'Float Test17: Small float NOT IN RANGE (-0.0001, 0.0001)');
      x.test(this.isValid("address.longitude = 0.001",
        "AND(GTE(foam.core.auth.User.address.foam.core.auth.Address.longitude, " + testFloatStart(0.001) + "),LT(foam.core.auth.User.address.foam.core.auth.Address.longitude, " + testFloatEnd(0.001) + "))"),
        "Float Test18: Small float equals 0.001");

      // Date format tests
      x.test(this.isValidSymbol('date', '2025-01-01', [testDate([2025, 0, 1, 12]), testDate([2025, 0, 2, 12])].toString()), 'Date Test1: ISO date YYYY-MM-DD');
      x.test(this.isValidSymbol('date', '25/10/01', [testDate([2025, 9, 1, 12]), testDate([2025, 9, 2, 12])].toString()), 'Date Test2: Short date YY/MM/DD');
      x.test(this.isValidSymbol('date', 'TODAY', [testToday(0), testToday(1)].toString()), 'Date Test3: TODAY');
      x.test(this.isValidSymbol('date', 'TODAY+5', [testToday(5), testToday(6)].toString()), 'Date Test4: TODAY+5');
      x.test(this.isValidSymbol('date', 'TODAY-2', [testToday(-2), testToday(-1)].toString()), 'Date Test5: TODAY-2');

      // A record created right now must match a DateTime search ending at
      // TODAY, in any browser timezone and at any hour.
      let now       = new Date();
      let todayTime = this.SimpleQueryParser.create({of: foam.core.auth.User}).parseString('TODAY', 'datetime');
      x.test(todayTime[0] <= now && now < todayTime[1], 'Date Test5b: DateTime TODAY contains the current time');

      // Date symbol tests with different time components
      // 1. Add hours
      x.test(this.isValidSymbol(
        'datetime',
        '2025-01-01T15',
        [testDate([2025, 0, 1, 15]), testDate([2025, 0, 1, 16])].toString()
      ), 'Date Test6: ISO date with hours');

      // 2. Add hours and minutes
      x.test(this.isValidSymbol(
        'datetime',
        '25/10/01T16:30',
        [testDate([2025, 9, 1, 16, 30]), testDate([2025, 9, 1, 16, 31])].toString()
      ), 'Date Test7: ISO date with hours and minutes');

      // 3. Add hours, minutes, and seconds
      x.test(this.isValidSymbol(
        'datetime',
        '2025-06-01T17:45:30',
        [testDate([2025, 5, 1, 17, 45, 30]), testDate([2025, 5, 1, 17, 45, 31])].toString()
      ), 'Date Test8: ISO date with hours, minutes and seconds');

      // 4. Add hours, minutes, seconds and milliseconds
      x.test(this.isValidSymbol(
        'datetime',
        '2025-06-01T18:45:30.123',
        [testDate([2025, 5, 1, 18, 45, 30, 123]), testDate([2025, 5, 1, 18, 45, 30, 124])].toString()
      ), 'Date Test9: ISO date with hours, minutes, seconds and milliseconds');

      // 5. Add hours, minutes, seconds, milliseconds and the UTC timezone
      x.test(this.isValidSymbol(
        'datetime',
        '2025-05-30T07:15:30.123Z',
        [testDate([2025, 4, 30, 7, 15, 30, 123]), testDate([2025, 4, 30, 7, 15, 30, 124])].toString()
      ), 'Date Test10: ISO date with hours, minutes, seconds, milliseconds and the UTC timezone');

      // Date comparison tests
      x.test(this.isValid('created=2025-01-01',
          'AND(GTE(foam.core.auth.User.created, ' + testDate([2025, 0, 1, 0]).toString() +  '),LT(foam.core.auth.User.created, ' + testDate([2025, 0, 2, 0]).toString() + '))'),
          'Date Test11: Date equality');
      x.test(this.isValid('created = 2025-05-31',
          'AND(GTE(foam.core.auth.User.created, ' + testDate([2025, 4, 31, 0]).toString() +  '),LT(foam.core.auth.User.created, ' + testDate([2025, 5, 1, 0]).toString() + '))'),
          'Date Test12: Date equality without spaces');
      x.test(this.isValid('birthday > TODAY-7',
          'GT(foam.core.auth.User.birthday, ' + testToday(-6).toString() + ')'),
          'Date Test13: Relative date comparison less than');
      x.test(this.isValid('birthday <= TODAY+30',
          'LTE(foam.core.auth.User.birthday, ' + testToday(+31).toString() + ')'),
          'Date Test14: Relative date comparison grater than or equal');
       x.test(this.isValid('birthday IN RANGE (2025-03-31, 2025-04-30)',
          'AND(GTE(foam.core.auth.User.birthday, ' + testDate([2025, 2, 31, 12]).toString() + '),LT(foam.core.auth.User.birthday, ' +  testDate([2025, 4, 1, 12]).toString() + '))'),
          'Date Test15: Date in range');
      x.test(this.isValid('birthday NOT IN RANGE (2025-03-31, 2025-04-30)', // note +12 hours, birthdate is a Date, not a DateTime, hence it is set to noon
          'OR(GTE(foam.core.auth.User.birthday, ' + testDate([2025, 4, 1, 12]).toString() + '),LT(foam.core.auth.User.birthday, ' +  testDate([2025, 2, 31, 12]).toString() + '))'),
          'Date Test16: Date not in range');
      x.test(this.isValid('lastLogin IS EMPTY',
          'NOT(HAS(foam.core.auth.User.lastLogin))'),
          'Date Test17: Date is empty');
      x.test(this.isValid('lastLogin IS NOT EMPTY',
          'HAS(foam.core.auth.User.lastLogin)'),
          'Date Test18: Date is not empty');

      // Invalid date format tests - should NOT parse dates with dots or commas as separators
      x.test(!this.isValidSymbol('date', '2025.01.15', null), 'Date Test19: Date with dots (2025.01.15) should NOT parse');
      x.test(!this.isValidSymbol('date', '2025,01,15', null), 'Date Test20: Date with commas (2025,01,15) should NOT parse');
      x.test(!this.isValidSymbol('date', '25.01.15', null), 'Date Test21: Short date with dots (25.01.15) should NOT parse');

      // Combined date tests
      x.test(this.isValid('birthday IN RANGE (2025-03-31, 2025-04-30) AND lastLogin IS EMPTY', // note +12 hours, birthdate is a Date, not a DateTime, hence it is set to noon
          'AND(GTE(foam.core.auth.User.birthday, ' + testDate([2025, 2, 31, 12]).toString() + '),LT(foam.core.auth.User.birthday, ' +  testDate([2025, 4, 1, 12]).toString() + '),NOT(HAS(foam.core.auth.User.lastLogin)))'),
          'Date Test22: Date AND query');
      x.test(this.isValid('birthday NOT IN RANGE (2025-03-31, 2025-04-30) OR lastLogin IS NOT EMPTY', // note +12 hours, birthdate is a Date, not a DateTime, hence it is set to noon
          'OR(GTE(foam.core.auth.User.birthday, ' + testDate([2025, 4, 1, 12]).toString() + '),LT(foam.core.auth.User.birthday, ' +  testDate([2025, 2, 31, 12]).toString() + '),HAS(foam.core.auth.User.lastLogin))'),
          'Date Test23: Date OR query');

      // Number symbol tests
      x.test(this.isValidSymbol('number', "11", "11"), "Number Test1: The number is 11");
      x.test(this.isValidSymbol('numbers', "1, 2, 3", "1,2,3"), "Number Test2: The numbers 1, 2, 3");
      x.test(this.isValidSymbol('number', "-113", "-113"), "Number Test3: The negative number is -113");
      x.test(this.isValidSymbol('numbers', "1, -2, 33", "1,-2,33"), "Number Test4: The mixed numbers 1, -2, 33");
      x.test(this.isValidSymbol('numberArray', "1)", "1"), "Number Test5: The number array (1)");
      x.test(this.isValidSymbol('numberArray', "1,2, 3)", "1,2,3"), "Number Test6: The number array (1,2,3)");

      // Number properties tests
      x.test(this.isValid("id = 6", "EQ(foam.core.auth.User.id, 6)"), "Number Test7: The id equal to the value");
      x.test(this.isValid("id!=6", "NEQ(foam.core.auth.User.id, 6)"), "Number Test8: The id not equal to the value");
      x.test(this.isValid("id>6", "GT(foam.core.auth.User.id, 6)"), "Number Test9: The id greater than the value");
      x.test(this.isValid("id>=6", "GTE(foam.core.auth.User.id, 6)"), "Number Test10: The id greater than or equal to the value");
      x.test(this.isValid("id<6", "LT(foam.core.auth.User.id, 6)"), "Number Test11: The id less than the value");
      x.test(this.isValid("id<=6", "LTE(foam.core.auth.User.id, 6)"), "Number Test12: The id less than or equal to the value");
      x.test(this.isValid("id IN (6,7,8)", "IN(foam.core.auth.User.id, [6, 7, 8])"), "Number Test13: The id exactly matches any of the listed values");
      x.test(this.isValid('id NOT IN (6,7,8)', 'NOT(IN(foam.core.auth.User.id, [6, 7, 8]))'), 'Number Test14: The id does not exactly match any of the listed values');

      // Number combined properties tests
      // EQ only reduces against another EQ, so EQ AND LT stays unreduced even
      // when, as here, no id can satisfy both.
      x.test(this.isValid("id=16 AND id<9", "AND(EQ(foam.core.auth.User.id, 16),LT(foam.core.auth.User.id, 9))"), "Number Test15: The id equal to the value and less than a smaller value");
      x.test(this.isValid("id>9 AND id<16", "AND(GT(foam.core.auth.User.id, 9),LT(foam.core.auth.User.id, 16))"), "Number Test16: The id greater than a value and less than another value");
      x.test(this.isValid("id=18 OR id<9", 'OR(EQ(foam.core.auth.User.id, 18),LT(foam.core.auth.User.id, 9))'), "Number Test17: The id equal to the value or less than another value");

      // Enum properties tests
      x.test(this.isValid("lifecycleState= ACTIVE", "EQ(foam.core.auth.User.lifecycleState, ACTIVE)"), "Enum Test1: The status equal to the value");
      x.test(this.isValid("lifecycleState!=ACTIVE", "NEQ(foam.core.auth.User.lifecycleState, ACTIVE)"), "Enum Test2: The status not equal to the value");
      x.test(this.isValid("lifecycleState IN (ACTIVE,REJECTED)", "IN(foam.core.auth.User.lifecycleState, [ACTIVE, REJECTED])"), "Enum Test3: The status exactly matches any of the listed values");
      x.test(this.isValid("lifecycleState NOT IN ( ACTIVE, REJECTED )", "NOT(IN(foam.core.auth.User.lifecycleState, [ACTIVE, REJECTED]))"), "Enum Test4: The status does not exactly match any of the listed values");

      // Boolean properties tests
      x.test(this.isValid(" loginEnabled IS TRUE", "EQ(foam.core.auth.User.loginEnabled, true)"), "Boolean Test1: The enabled is true");
      x.test(this.isValid(" loginEnabled IS FALSE", "EQ(foam.core.auth.User.loginEnabled, false)"), "Boolean Test2: The enabled is false");

      // Parentheses tests
      x.test(this.isValid("( id = 6 )", "EQ(foam.core.auth.User.id, 6)"), "Parentheses Test1: The id equal to the value with parentheses");
      x.test(this.isValid(" (id=17 AND id<9) ", "AND(EQ(foam.core.auth.User.id, 17),LT(foam.core.auth.User.id, 9))"), "Parentheses Test2: The id equal to the value and less than a smaller value with parentheses");
      x.test(this.isValid(" (id>9 AND id<17) ", "AND(GT(foam.core.auth.User.id, 9),LT(foam.core.auth.User.id, 17))"), "Parentheses Test3: The id greater than a value and less than another value with parentheses");
      x.test(this.isValid(" (id=18 OR id<10) ", 'OR(EQ(foam.core.auth.User.id, 18),LT(foam.core.auth.User.id, 10))'), "Parentheses Test4: The id equal to the value or less than another value with parentheses");
      x.test(this.isValid(" NOT id=17 AND loginEnabled IS TRUE", "AND(NEQ(foam.core.auth.User.id, 17),EQ(foam.core.auth.User.loginEnabled, true))"), "Parentheses Test5: Negate the id equal to the value and login enabled is true with parentheses");

      // Reference properties tests (spid resolves to String via ServiceProvider's ID type)
      x.test(this.isValid('spid = someProvider', 'EQ(foam.core.auth.User.spid, "someProvider")'), "Reference Test1: String-ID reference with = operator");
      x.test(this.isValid('spid != someProvider', 'NEQ(foam.core.auth.User.spid, "someProvider")'), "Reference Test2: String-ID reference with != operator");
      x.test(this.isValid('spid : provider', 'CONTAINS_IC(foam.core.auth.User.spid, "provider")'), "Reference Test3: String-ID reference with CONTAINS operator (fallthrough preserved)");

      // Nested FObjectProperty (2 levels) tests — foam.parse.test.NestedQueryTestRoot
      let Root = foam.parse.test.NestedQueryTestRoot;

      // Predicate generation: full Dot chain Dot{Dot{mid,leaf},value}
      x.test(this.isValidFor(Root, "mid.leaf.value = hello",
        'EQ(foam.parse.test.NestedQueryTestRoot.mid.foam.parse.test.NestedQueryTestMid.leaf.foam.parse.test.NestedQueryTestLeaf.value, "hello")'),
        "Nested Test1: 2-level FObjectProperty path produces full Dot chain");

      // Evaluation end-to-end through .f()
      let leaf = foam.parse.test.NestedQueryTestLeaf.create({value: 'hello'});
      let mid  = foam.parse.test.NestedQueryTestMid.create({leaf: leaf});
      let root = Root.create({mid: mid});
      x.test(this.evaluateFor(Root, "mid.leaf.value = hello", root) === true,
        "Nested Test2: 2-level path evaluates true for matching object");
      x.test(this.evaluateFor(Root, "mid.leaf.value = other", root) === false,
        "Nested Test3: 2-level path evaluates false for non-matching object");

      // Suggestions: after typing "mid.leaf." the leaf fields are offered
      let sugs = this.collectSuggestions(Root, "mid.leaf.");
      x.test(sugs.indexOf('value') >= 0 && sugs.indexOf('code') >= 0,
        "Nested Test4: suggestions after 'mid.leaf.' include leaf fields (got: " + sugs.join(',') + ")");

      // Int leaf via the same chain — exercises the number compare path nested
      x.test(this.isValidFor(Root, "mid.leaf.code = 7",
        'EQ(foam.parse.test.NestedQueryTestRoot.mid.foam.parse.test.NestedQueryTestMid.leaf.foam.parse.test.NestedQueryTestLeaf.code, 7)'),
        "Nested Test5: nested Int leaf produces EQ with full Dot chain");
      let leaf2 = foam.parse.test.NestedQueryTestLeaf.create({value: 'x', code: 7});
      let root2 = Root.create({mid: foam.parse.test.NestedQueryTestMid.create({leaf: leaf2})});
      x.test(this.evaluateFor(Root, "mid.leaf.code = 7", root2) === true,
        "Nested Test6: nested Int leaf evaluates true");

      // Intermediate folder navigation: after 'mid.' the inner FObjectProperty folder 'leaf'
      // must surface as a navigation step (so you can drill into it), not just leak at the root.
      // Suggestion text is the current segment only (relative), so the suggestor appends it to
      // what's typed instead of duplicating the prefix: at 'mid.' the folder shows as 'leaf.'.
      let midSugs = this.collectSuggestions(Root, "mid.");
      x.test(midSugs.indexOf('tag') >= 0,
        "Nested Test7a: 'mid.' offers the scalar sibling 'tag' (got: " + midSugs.join(',') + ")");
      x.test(midSugs.indexOf('leaf.') >= 0,
        "Nested Test7b: 'mid.' offers the inner folder as the bare segment 'leaf.' (got: " + midSugs.join(',') + ")");

      // A folder is navigation-only — never a valid standalone query (must drill to a scalar leaf).
      x.test(this.buildPredicateFor(Root, "mid") == null,
        "Nested Test8: a folder ('mid') alone is not a valid query");
      x.test(this.buildPredicateFor(Root, "mid.leaf") == null,
        "Nested Test9: a nested folder ('mid.leaf') alone is not a valid query");

    },

    function buildPredicate(query) {
      // Assuming foam.parse.SimpleQueryParser.parse returns a predicate object
      let parser = this.SimpleQueryParser.create({of: foam.core.auth.User});
      let predicate = parser.parseString(query);
      return predicate || null;
    },

    function isValidSymbol(symbolName, input, expectedOutput, isFloat=false) {
      let parser = this.SimpleQueryParser.create({of: foam.core.auth.User});
      let result = parser.parseString(input, symbolName);
      // If expectedOutput is null, we're testing that parsing should fail
      if ( expectedOutput == null ) {
        return result == null;
      }
      if ( result == null ) return false;
      if ( isFloat ) {
        result = parseFloat(result[0]).toFixed(3);
        expectedOutput = parseFloat(expectedOutput).toFixed(3);
      }
      console.log("Result: " + result.toString() + ", Expected: " + expectedOutput);
      return result.toString().trim().toLowerCase() === expectedOutput.toString().trim().toLowerCase();
    },

    function isValid(query, statement) {
      let result = this.buildPredicate(query);
      if ( result == null ) return false;
      console.log("Result: " + result.toString() + ", Expected: " + statement);
      // Assuming result.partialEval() returns a simplified predicate
      result = result.partialEval ? result.partialEval() : result;
      return statement.trim().toLowerCase() === result.toString().trim().toLowerCase();
    },

    function evaluate(query, user) {
      var predicate = this.buildPredicate(query);
      if ( predicate == null ) return false;
      // Assuming predicate.f(user) evaluates the predicate against the user
      return predicate.f ? predicate.f(user) : false;
    }
    ,
    function buildPredicateFor(of, query) {
      let parser    = this.SimpleQueryParser.create({of: of});
      let predicate = parser.parseString(query);
      return predicate || null;
    },

    function isValidFor(of, query, statement) {
      let result = this.buildPredicateFor(of, query);
      if ( result == null ) return false;
      result = result.partialEval ? result.partialEval() : result;
      console.log("Result: " + result.toString() + ", Expected: " + statement);
      return statement.trim().toLowerCase() === result.toString().trim().toLowerCase();
    },

    function evaluateFor(of, query, obj) {
      let predicate = this.buildPredicateFor(of, query);
      if ( predicate == null ) return false;
      return predicate.f ? predicate.f(obj) : false;
    },

    function collectSuggestions(of, query) {
      // Mirror SmartView's apply callback: collect suggestion text at the
      // furthest parse position reached for a partial query.
      let parser      = this.SimpleQueryParser.create({of: of});
      let suggestions = {};
      let maxPos      = 0;
      let apply = function(p, grammar) {
        try {
          if ( p.suggest && this.pos >= maxPos ) {
            let s = p.suggest();
            if ( s && s.text ) {
              if ( this.pos > maxPos ) { suggestions = {}; maxPos = this.pos; }
              suggestions[s.text] = s;
            }
          }
        } catch (e) {}
        return p.parse(this, grammar);
      };
      parser.parseString(query, undefined, apply);
      return Object.keys(suggestions);
    }
  ]
});
