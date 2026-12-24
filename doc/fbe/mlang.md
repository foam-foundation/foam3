<flow name="be:mlang" category="DOC/EXAMPLES" description="Live examples of MLang, FOAM's cross-platform query and expression language that runs in JavaScript, Java and SQL." spid="foam" keywords="mlang,query,predicate,expression,sql,fbe,example,knowledge" childLock="true"/>

<tocconfig index></tocconfig>

# FOAM MLang By Example

<term term="MLang"></term> (Modelled Language) is FOAM's cross-platform query and expression language. MLangs compile to the same AST in JavaScript, Java, and SQL, enabling queries written once to execute anywhere.

<toc></toc>

## Overview

MLangs serve multiple purposes:

| Category | Purpose | Examples |
|----------|---------|----------|
| **Predicates** | Filter data (WHERE clauses) | EQ, GT, AND, OR, CONTAINS |
| **Comparators** | Sort data (ORDER BY) | DESC, THEN_BY, compound sorts |
| **Expressions** | Compute values | ADD, MUL, DOT, property access |
| **Sinks** | Aggregate results | COUNT, SUM, GROUP_BY, MAP |

### Why MLang?

- **Cross-platform** — Same query works in JS, Java, and SQL
- **Type-safe** — Properties are referenced by constants, not strings
- **Composable** — Build complex queries from simple parts
- **Optimizable** — Queries can be analyzed and optimized

---

## Setup

Create a singleton for convenient access to MLang expressions.

<example id="setup">

```javascript
// Most MLang expressions are on foam.mlang.Expressions
globalThis.M = foam.mlang.ExpressionsSingleton.create();

// Sample data model
foam.CLASS({
  name: 'Person',
  properties: [
    { class: 'String', name: 'id' },
    { class: 'String', name: 'name' },
    { class: 'Int', name: 'age' },
    { class: 'Float', name: 'salary' }
  ]
});

// Sample DAO with test data
globalThis.dao = foam.dao.EasyDAO.create({
  of: Person,
  seqNo: true,
  daoType: 'MDAO',
  testData: [
    { id: 'John', name: 'John', age: 21, salary: 100 },
    { id: 'Dave', name: 'Dave', age: 18, salary: 50 },
    { id: 'Steve', name: 'Steve', age: 18, salary: 75 },
    { id: 'Andy', name: 'Andy', age: 28, salary: 125 },
    { id: 'Dave2', name: 'Dave', age: 23, salary: 80 }
  ]
});
```

</example>

---

## Predicates

<term term="Predicates"></term> are boolean expressions used to filter data. They implement `f(obj)` returning true/false.

### Quick Reference

| Predicate | Description | Example |
|-----------|-------------|---------|
| `TRUE` / `FALSE` | Constants | `M.TRUE` |
| `EQ(a, b)` | Equals | `M.EQ(Person.NAME, 'John')` |
| `NEQ(a, b)` | Not equals | `M.NEQ(Person.AGE, 18)` |
| `LT(a, b)` | Less than | `M.LT(Person.AGE, 21)` |
| `LTE(a, b)` | Less than or equal | `M.LTE(Person.AGE, 21)` |
| `GT(a, b)` | Greater than | `M.GT(Person.SALARY, 100)` |
| `GTE(a, b)` | Greater than or equal | `M.GTE(Person.AGE, 18)` |
| `AND(a, b, ...)` | Logical AND | `M.AND(p1, p2, p3)` |
| `OR(a, b, ...)` | Logical OR | `M.OR(p1, p2)` |
| `NOT(a)` | Logical NOT | `M.NOT(predicate)` |
| `IN(prop, array)` | Value in array | `M.IN(Person.NAME, ['John', 'Dave'])` |
| `CONTAINS(prop, str)` | String contains | `M.CONTAINS(Person.NAME, 'oh')` |
| `CONTAINS_IC(prop, str)` | Contains (case-insensitive) | `M.CONTAINS_IC(Person.NAME, 'OH')` |
| `STARTS_WITH(prop, str)` | String starts with | `M.STARTS_WITH(Person.NAME, 'J')` |
| `STARTS_WITH_IC` | Starts with (case-insensitive) | `M.STARTS_WITH_IC(Person.NAME, 'j')` |
| `HAS(prop)` | Property has value | `M.HAS(Person.NAME)` |
| `INSTANCE_OF(class)` | Type check | `M.INSTANCE_OF(Person)` |
| `KEYWORD(str)` | Full-text search | `M.KEYWORD('john')` |

---

## Basic Predicates

### TRUE and FALSE

Constant predicates useful as defaults or in generated queries.

<example id="true-false">

```javascript
log('TRUE:  ', M.TRUE.f());
log('FALSE: ', M.FALSE.f());
```

</example>

### EQ (Equals)

The most common predicate — tests equality between a property and a value.

<example id="eq">

```javascript
// Using M.EQ
globalThis.dao.where(M.EQ(Person.NAME, 'John')).select().then(a => log(a.array));

// EQ can also compare two properties
globalThis.dao.where(M.EQ(Person.NAME, Person.ID)).select().then(a => log(a.array));
```

</example>

### NEQ (Not Equals)

<example id="neq">

```javascript
globalThis.dao.where(M.NEQ(Person.NAME, 'John')).select().then(a => log(a.array));
```

</example>

### LT, LTE, GT, GTE (Comparisons)

<example id="comparisons">

```javascript
// Less than
globalThis.dao.where(M.LT(Person.AGE, 21)).select().then(a => log(a.array));

// Less than or equal
globalThis.dao.where(M.LTE(Person.AGE, 21)).select().then(a => log(a.array));

// Greater than
globalThis.dao.where(M.GT(Person.AGE, 21)).select().then(a => log(a.array));

// Greater than or equal
globalThis.dao.where(M.GTE(Person.AGE, 21)).select().then(a => log(a.array));
```

</example>

---

## Logical Operators

### AND

Combines predicates — all must be true.

<example id="and">

```javascript
// All conditions must match
globalThis.dao.where(M.AND(
  M.EQ(Person.NAME, 'Dave'),
  M.GT(Person.AGE, 20)
)).select().then(a => log(a.array));

// Multiple arguments supported
globalThis.dao.where(M.AND(
  M.GTE(Person.AGE, 18),
  M.LTE(Person.AGE, 25),
  M.GT(Person.SALARY, 50)
)).select().then(a => log(a.array));
```

</example>

### OR

Combines predicates — any can be true.

<example id="or">

```javascript
globalThis.dao.where(M.OR(
  M.EQ(Person.NAME, 'John'),
  M.EQ(Person.NAME, 'Dave')
)).select().then(a => log(a.array));
```

</example>

### NOT

Negates a predicate.

<example id="not">

```javascript
globalThis.dao.where(M.NOT(M.EQ(Person.NAME, 'John'))).select().then(a => log(a.array));

// Equivalent to NEQ
globalThis.dao.where(M.NEQ(Person.NAME, 'John')).select().then(a => log(a.array));
```

</example>

---

## String Predicates

### HAS

Tests if a property has a non-empty value.

<example id="has">

```javascript
var p = M.HAS(Person.NAME);
log('HAS name "John":', p.f(Person.create({ name: 'John' })));
log('HAS name "":', p.f(Person.create({ name: '' })));
log('HAS no name:', p.f(Person.create()));
```

</example>

### CONTAINS and CONTAINS_IC

Tests if a string property contains a substring.

<example id="contains">

```javascript
// Case-sensitive
globalThis.dao.where(M.CONTAINS(Person.NAME, 'oh')).select().then(a => log(a.array));

// Case-insensitive
globalThis.dao.where(M.CONTAINS_IC(Person.NAME, 'OH')).select().then(a => log(a.array));
```

</example>

### STARTS_WITH and STARTS_WITH_IC

Tests if a string property starts with a prefix.

<example id="starts-with">

```javascript
// Case-sensitive
globalThis.dao.where(M.STARTS_WITH(Person.NAME, 'D')).select().then(a => log(a.array));

// Case-insensitive
globalThis.dao.where(M.STARTS_WITH_IC(Person.NAME, 'd')).select().then(a => log(a.array));
```

</example>

### ENDS_WITH

Tests if a string property ends with a suffix (case-sensitive).

<example id="ends-with">

```javascript
globalThis.dao.where(M.ENDS_WITH(Person.NAME, 'e')).select().then(a => log(a.array));
```

</example>

### REG_EXP

Tests against a regular expression.

<example id="regexp">

```javascript
// Names containing 'a' or 'e'
globalThis.dao.where(M.REG_EXP(Person.NAME, /[ae]/i)).select().then(a => log(a.array));
```

</example>

---

## Collection Predicates

### IN

Tests if a value is in an array.

<example id="in">

```javascript
globalThis.dao.where(M.IN(Person.NAME, ['John', 'Steve'])).select().then(a => log(a.array));
```

</example>

### INSTANCE_OF

Tests if an object is an instance of a class.

<example id="instance-of">

```javascript
var p = M.INSTANCE_OF(Person);
log('Person instance:', p.f(Person.create({ name: 'test' })));
log('Plain object:', p.f({ name: 'test' }));
```

</example>

---

## Full-Text Search

### KEYWORD

Searches across all searchable properties of a model.

<example id="keyword">

```javascript
// Searches name and other string properties
globalThis.dao.where(M.KEYWORD('john')).select().then(a => log(a.array));

// Partial match
globalThis.dao.where(M.KEYWORD('dav')).select().then(a => log(a.array));
```

</example>

---

## Comparators

<term term="Comparators"></term> define sort order for `orderBy()`. They implement `compare(a, b)` returning negative, zero, or positive.

### Quick Reference

| Comparator | Description |
|------------|-------------|
| `property` | Ascending by property |
| `DESC(property)` | Descending by property |
| `THEN_BY(c1, c2)` | Compound sort |

### DESC (Descending)

<example id="desc">

```javascript
// Ascending (default)
globalThis.dao.orderBy(Person.AGE).select().then(a => log(a.array));

// Descending
globalThis.dao.orderBy(M.DESC(Person.AGE)).select().then(a => log(a.array));
```

</example>

### THEN_BY (Compound Sort)

Sort by multiple criteria — when the first comparator returns equal, use the second.

<example id="then-by">

```javascript
// Sort by age, then by name
globalThis.dao.orderBy(M.THEN_BY(Person.AGE, Person.NAME)).select().then(a => log(a.array));

// Sort by age descending, then by salary ascending
globalThis.dao.orderBy(M.THEN_BY(
  M.DESC(Person.AGE),
  Person.SALARY
)).select().then(a => log(a.array));
```

</example>

### Compound orderBy Shortcut

Multiple arguments to `orderBy()` are automatically combined with THEN_BY.

<example id="orderby-shortcut">

```javascript
// Equivalent to THEN_BY
globalThis.dao.orderBy(Person.AGE, Person.NAME).select().then(a => log(a.array));

// With DESC
globalThis.dao.orderBy(M.DESC(Person.AGE), Person.NAME).select().then(a => log(a.array));
```

</example>

---

## Expressions

<term term="Expressions"></term> compute values from objects. Used in predicates, comparators, and projections.

### Property Access

Properties are expressions that extract their value from an object.

<example id="property-expr">

```javascript
var john = Person.create({ name: 'John', age: 25 });

// Property.f(obj) extracts the value
log('Name:', Person.NAME.f(john));
log('Age:', Person.AGE.f(john));
```

</example>

### Arithmetic Expressions

| Expression | Description |
|------------|-------------|
| `ADD(a, b)` | Addition |
| `SUB(a, b)` | Subtraction |
| `MUL(a, b)` | Multiplication |
| `DIV(a, b)` | Division |
| `MAX_FUNC(a, b)` | Maximum |
| `MIN_FUNC(a, b)` | Minimum |

<example id="arithmetic">

```javascript
var john = Person.create({ name: 'John', age: 25, salary: 100 });

// Compute expressions
log('Age + 10:', M.ADD(Person.AGE, 10).f(john));
log('Salary * 2:', M.MUL(Person.SALARY, 2).f(john));
log('Age / 5:', M.DIV(Person.AGE, 5).f(john));

// Use in predicates
globalThis.dao.where(M.GT(M.MUL(Person.AGE, 2), 40)).select().then(a => log(a.array));
```

</example>

### DOT (Nested Property Access)

Access properties of nested objects.

<example id="dot">

```javascript
foam.CLASS({
  name: 'Company',
  properties: ['name', 'ceo']
});

var company = Company.create({
  name: 'Acme',
  ceo: Person.create({ name: 'John', age: 45 })
});

// Access nested property
var ceoAge = M.DOT(Company.CEO, Person.AGE);
log('CEO Age:', ceoAge.f(company));
```

</example>

---

## Sinks

<term term="Sinks"></term> process and aggregate results from `select()`. They implement `put(obj)` for each result.

### Quick Reference

| Sink | Description | Result Property |
|------|-------------|-----------------|
| `ArraySink` | Collect to array | `.array` |
| `COUNT()` | Count results | `.value` |
| `SUM(expr)` | Sum values | `.value` |
| `AVG(expr)` | Average values | `.value` |
| `MIN(expr)` | Minimum value | `.value` |
| `MAX(expr)` | Maximum value | `.value` |
| `GROUP_BY(expr, sink)` | Group by expression | `.groups` |
| `MAP(expr, sink)` | Transform values | delegates to sink |
| `UNIQUE(expr, sink)` | Deduplicate | delegates to sink |
| `SEQ(sink1, sink2)` | Multiple sinks | results in each |

---

## Aggregation Sinks

### COUNT

<example id="count">

```javascript
globalThis.dao.select(M.COUNT()).then(function(count) {
  log('Total count:', count.value);
});

// Count with filter
globalThis.dao.where(M.GT(Person.AGE, 20)).select(M.COUNT()).then(function(count) {
  log('Count age > 20:', count.value);
});
```

</example>

### SUM

<example id="sum">

```javascript
globalThis.dao.select(M.SUM(Person.SALARY)).then(function(sum) {
  log('Total salary:', sum.value);
});

// Sum with filter
globalThis.dao.where(M.GT(Person.AGE, 20)).select(M.SUM(Person.SALARY)).then(function(sum) {
  log('Salary where age > 20:', sum.value);
});
```

</example>

### AVG (Average)

<example id="avg">

```javascript
globalThis.dao.select(M.AVG(Person.AGE)).then(function(avg) {
  log('Average age:', avg.value);
});
```

</example>

### MIN and MAX

<example id="min-max">

```javascript
globalThis.dao.select(M.MIN(Person.AGE)).then(function(min) {
  log('Minimum age:', min.value);
});

globalThis.dao.select(M.MAX(Person.SALARY)).then(function(max) {
  log('Maximum salary:', max.value);
});
```

</example>

---

## Grouping and Transformation

### GROUP_BY

Groups results by an expression, applying a sink to each group.

<example id="group-by">

```javascript
// Group by age, count each group
globalThis.dao.select(M.GROUP_BY(Person.AGE, M.COUNT())).then(function(groups) {
  log('Groups:', groups.groupKeys);
  for (var age of groups.groupKeys) {
    log('Age', age, ':', groups.groups[age].value, 'people');
  }
});

// Group by age, collect names
globalThis.dao.select(M.GROUP_BY(Person.AGE, M.MAP(Person.NAME, foam.dao.ArraySink.create()))).then(function(groups) {
  for (var age of groups.groupKeys) {
    log('Age', age, ':', groups.groups[age].delegate.array.join(', '));
  }
});
```

</example>

### MAP

Transforms each value through an expression before passing to another sink.

<example id="map">

```javascript
// Extract just the names. select() resolves with the MAP sink, so keep a
// reference to the ArraySink that receives the values.
var names = foam.dao.ArraySink.create();
globalThis.dao.select(M.MAP(Person.NAME, names)).then(function() {
  log('Names:', names.array);
});

// Compute derived values
var salaries = foam.dao.ArraySink.create();
globalThis.dao.select(M.MAP(M.MUL(Person.SALARY, 12), salaries)).then(function() {
  log('Annual salaries:', salaries.array);
});
```

</example>

### UNIQUE

Passes on only the first object for each distinct value of an expression. The delegate receives whole objects, not the values.

<example id="unique">

```javascript
// One person per unique age
var byAge = foam.dao.ArraySink.create();
globalThis.dao.select(M.UNIQUE(Person.AGE, byAge)).then(function() {
  log('Unique ages:', byAge.array.map(function(p) { return p.age; }));
});

// One person per unique name
var byName = foam.dao.ArraySink.create();
globalThis.dao.select(M.UNIQUE(Person.NAME, byName)).then(function() {
  log('Unique names:', byName.array.map(function(p) { return p.name; }));
});
```

</example>

### SEQ (Sequence)

Passes each result to multiple sinks.

<example id="seq">

```javascript
var count = M.COUNT();
var sum = M.SUM(Person.SALARY);

globalThis.dao.select(M.SEQ(count, sum)).then(function() {
  log('Count:', count.value);
  log('Sum:', sum.value);
});
```

</example>

---

## Advanced Patterns

### Computed Predicates

Combine expressions and predicates for complex conditions.

<example id="computed-predicates">

```javascript
// Age times 2 is greater than 40
globalThis.dao.where(M.GT(M.MUL(Person.AGE, 2), 40)).select().then(a => log(a.array));

// Salary is more than age * 5
globalThis.dao.where(M.GT(Person.SALARY, M.MUL(Person.AGE, 5))).select().then(a => log(a.array));
```

</example>

### Dynamic Queries

Build queries programmatically.

<example id="dynamic-queries">

```javascript
function buildQuery(filters) {
  var predicates = [];

  if (filters.name) {
    predicates.push(M.CONTAINS_IC(Person.NAME, filters.name));
  }
  if (filters.minAge) {
    predicates.push(M.GTE(Person.AGE, filters.minAge));
  }
  if (filters.maxSalary) {
    predicates.push(M.LTE(Person.SALARY, filters.maxSalary));
  }

  return predicates.length ? M.AND(...predicates) : M.TRUE;
}

// Use the dynamic query
var query = buildQuery({ minAge: 20, maxSalary: 100 });
globalThis.dao.where(query).select().then(a => log(a.array));
```

</example>

### Subqueries with MAP

Use MAP to extract IDs for subqueries (manual joins).

<example id="subquery">

```javascript
// Get IDs of adults
var adultIds = foam.dao.ArraySink.create();

globalThis.dao.where(M.GTE(Person.AGE, 21))
   .select(M.MAP(Person.ID, adultIds))
   .then(function() {
     log('Adult IDs:', adultIds.array);

     // Use in another query
     return globalThis.dao.where(M.IN(Person.ID, adultIds.array)).select();
   })
   .then(a => log(a.array));
```

</example>

---

## MLang SQL Translation

MLangs translate to SQL when used with SQL-backed DAOs:

| MLang | SQL |
|-------|-----|
| `EQ(prop, val)` | `prop = val` |
| `NEQ(prop, val)` | `prop <> val` |
| `LT(prop, val)` | `prop < val` |
| `GT(prop, val)` | `prop > val` |
| `AND(a, b)` | `a AND b` |
| `OR(a, b)` | `a OR b` |
| `NOT(a)` | `NOT a` |
| `IN(prop, arr)` | `prop IN (...)` |
| `CONTAINS(prop, str)` | `prop LIKE '%str%'` |
| `STARTS_WITH(prop, str)` | `prop LIKE 'str%'` |
| `orderBy(DESC(prop))` | `ORDER BY prop DESC` |
| `COUNT()` | `SELECT COUNT(*)` |
| `SUM(prop)` | `SELECT SUM(prop)` |

---

## Summary

### Best Practices

1. **Compose predicates** — Build complex queries from simple parts
2. **Use appropriate sinks** — COUNT is more efficient than selecting and counting
3. **Leverage GROUP_BY** — Aggregate in the DAO, not in application code
4. **Build queries dynamically** — Use arrays and spread operators for variable conditions

### Common Patterns

```javascript
// Filter + Sort + Paginate
globalThis.dao.where(M.GTE(Person.AGE, 18))
   .orderBy(M.DESC(Person.SALARY))
   .skip(10)
   .limit(20)
   .select();

// Aggregate statistics
Promise.all([
  globalThis.dao.select(M.COUNT()),
  globalThis.dao.select(M.AVG(Person.AGE)),
  globalThis.dao.select(M.SUM(Person.SALARY))
]).then(([count, avg, sum]) => {
  log('Stats:', count.value, avg.value, sum.value);
});

// Group and aggregate
globalThis.dao.select(M.GROUP_BY(Person.AGE, M.COUNT()));
```

---

## See Also

- [FOAM DAO By Example](be:dao) — DAO operations and patterns
- [foam.mlang package](https://github.com/foam-foundation/foam3/tree/development/src/foam/mlang) — Source code

<glossary>
  <def term="MLang" definition="Model Language. FOAM's cross-platform query and expression language that compiles to the same AST in JavaScript, Java, and SQL."></def>
  <def term="Predicates" definition="Boolean expressions used to filter data. Implement f(obj) returning true/false. Used in DAO where() clauses."></def>
  <def term="Comparators" definition="Expressions that define sort order. Implement compare(a, b) returning negative, zero, or positive. Used in DAO orderBy()."></def>
  <def term="Expressions" definition="Computations that extract or derive values from objects. Properties, arithmetic, and nested access are all expressions."></def>
  <def term="Sinks" definition="Objects that process results from DAO select(). Implement put(obj) for each result and may aggregate values."></def>
  <def term="EQ" definition="Equals predicate. Tests if a property equals a value or another property."></def>
  <def term="AND" definition="Logical AND predicate. All sub-predicates must be true."></def>
  <def term="OR" definition="Logical OR predicate. Any sub-predicate can be true."></def>
  <def term="NOT" definition="Logical NOT predicate. Negates the sub-predicate."></def>
  <def term="IN" definition="Collection predicate. Tests if a value is contained in an array."></def>
  <def term="CONTAINS" definition="String predicate. Tests if a property contains a substring."></def>
  <def term="DESC" definition="Descending comparator. Reverses the natural sort order of a property."></def>
  <def term="THEN_BY" definition="Compound comparator. Uses second comparator when first returns equal."></def>
  <def term="COUNT" definition="Aggregation sink. Counts the number of results."></def>
  <def term="SUM" definition="Aggregation sink. Sums values of an expression across all results."></def>
  <def term="AVG" definition="Aggregation sink. Computes average of an expression across all results."></def>
  <def term="GROUP_BY" definition="Grouping sink. Groups results by an expression and applies a sink to each group."></def>
  <def term="MAP" definition="Transformation sink. Extracts expression values and passes to another sink."></def>
  <def term="UNIQUE" definition="Deduplication sink. Passes on only the first object for each distinct expression value."></def>
  <def term="SEQ" definition="Sequence sink. Passes each result to multiple sinks in parallel."></def>
  <def term="DOT" definition="Nested property access expression. Extracts properties from nested objects."></def>
  <def term="KEYWORD" definition="Full-text search predicate. Searches across all searchable properties of a model."></def>
</glossary>
