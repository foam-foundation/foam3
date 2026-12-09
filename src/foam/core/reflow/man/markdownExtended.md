<flow name="manual:ExtendedMarkdown" category="MANUAL" keywords="knowledge" spid="foam" description="FLOW Markdown extended features: table of contents, searchable sections, glossary terms, permission-based content and live code examples."/>

# FLOW Markdown - Extended Features

This document covers the extended features available in FLOW Markdown beyond standard markdown syntax. These features enable interactive documentation, searchable sections, glossaries, permission-based content, and live code examples.

## Table of Contents System

The TOC system provides automatic table of contents generation with optional section numbering.

### Basic Usage

```html
<toc></toc>

<h1>Introduction</h1>
<p>Some content...</p>

<h2>Background</h2>
<p>More content...</p>
```

### Numbered Sections

Enable hierarchical numbering with `<tocconfig>`:

```html
<tocconfig index></tocconfig>
<toc></toc>

<h1>Introduction</h1>
<h2>Background</h2>
<h2>Overview</h2>
<h1>Getting Started</h1>
```

This renders headings as:
- 1. Introduction
- 1.1. Background
- 1.2. Overview
- 2. Getting Started

### TOC Attributes

| Element | Attribute | Description |
|---------|-----------|-------------|
| `<tocconfig>` | `index` | Enables hierarchical numbering on headings |
| `<toc>` | `title` | Custom title (default: "Table of Contents"). Set empty to hide. |

### Heading Levels

Four heading levels are supported: `<h1>`, `<h2>`, `<h3>`, `<h4>`. Each heading automatically generates an anchor ID for deep linking from the TOC.

### Composable Documents

The TOC system works across included documents:

```html
<!-- book.md -->
<tocconfig index></tocconfig>
<toc></toc>
<include src="chapter1.md"></include>
<include src="chapter2.md"></include>
```

Headings from all included files are collected and numbered correctly.

## Searchable Sections

The section system wraps content into searchable, filterable units with their own headings.

### Basic Usage

```html
<search></search>
<searchcount></searchcount>

<section1 title="Introduction">
  This is the intro section content.
</section1>

<section2 title="Getting Started">
  More content here.
</section2>
```

### Section Elements

| Element | Description |
|---------|-------------|
| `<section1>` | Level 1 section (like h1) |
| `<section2>` | Level 2 section (like h2) |
| `<section3>` | Level 3 section (like h3) |
| `<section4>` | Level 4 section (like h4) |
| `<search>` | Search input field |
| `<searchcount>` | Displays "Showing X of Y sections" |

### Search Behavior

- Typing in the search box filters sections in real-time
- Sections whose title or content match the query remain visible
- Non-matching sections are hidden
- Empty query shows all sections
- Search is case-insensitive

### Search with Label

Labels can be added inline:

```html
Filter: <search placeholder="Search documentation..."></search>
```

### Combined with TOC

Sections work with the TOC indexing system:

```html
<tocconfig index></tocconfig>
<search></search>
<searchcount></searchcount>
<toc></toc>

<section1 title="Introduction">
  Content here...
</section1>

<section2 title="Background">
  More content...
</section2>
```

## Glossary System

The glossary system provides inline term definitions with popup lookups and auto-generated glossaries.

### Defining Terms

Use `<def>` to define terms:

```html
<def term="DAO" definition="Data Access Object. Provides CRUD operations for data storage."></def>
<def term="FOAM" definition="Feature-Oriented Active Modeller." source="foam-framework.github.io"></def>
```

### Referencing Terms

Use `<term>` to create clickable references:

```html
<p>The <term term="FOAM"></term> framework uses <term term="DAO"></term>s for data access.</p>
```

Clicking a term displays a popup with its definition.

### Term Attributes

| Element | Attribute | Description |
|---------|-----------|-------------|
| `<def>` | `term` | The term being defined (required) |
| `<def>` | `definition` | The definition text (required) |
| `<def>` | `source` | Optional source or citation |
| `<term>` | `term` | The term to look up (required) |

### Rendering a Glossary

Use `<glossary>` to render all defined terms alphabetically:

```html
<!-- Define terms anywhere in the document -->
<def term="API" definition="Application Programming Interface."></def>
<def term="REST" definition="Representational State Transfer."></def>

<!-- Render the glossary -->
<glossary></glossary>
```

### Container Style

Definitions can be grouped inside the glossary tag:

```html
<glossary>
  <def term="DAO" definition="Data Access Object."></def>
  <def term="View" definition="A reactive UI component."></def>
</glossary>
```

### Composable Definitions

Terms defined in included documents are collected:

```html
<!-- chapter1.md -->
<def term="DAO" definition="Data Access Object."></def>
<p>A <term term="DAO"></term> provides CRUD operations...</p>

<!-- chapter2.md -->
<def term="MDAO" definition="In-memory DAO."></def>
<p>For testing, use <term term="MDAO"></term>...</p>

<!-- book.md -->
<include src="chapter1.md"></include>
<include src="chapter2.md"></include>
<glossary></glossary>  <!-- Collects DAO and MDAO -->
```

## Permissioned Content

Conditionally display content based on user permissions.

### Basic Usage

```html
<permissioned permission="menu.admin.addUsers">
  <h2>Adding Users</h2>
  <p>To add a new user, click the Add User button...</p>
</permissioned>
```

### Multiple Permissions (ANY)

Show content if user has at least one permission:

```html
<permissioned permission="admin.users, admin.roles">
  <p>User management options...</p>
</permissioned>
```

### Multiple Permissions (ALL)

Show content only if user has all permissions:

```html
<permissioned permission="admin.users, admin.roles" require="all">
  <p>Advanced user-role configuration...</p>
</permissioned>
```

### Negated Permissions

Show content when user does NOT have the permission:

```html
<permissioned permission="premium.features" negate>
  <p>Upgrade to Premium to access this feature.</p>
</permissioned>
```

### Permissioned Attributes

| Attribute | Description |
|-----------|-------------|
| `permission` | Permission ID(s) to check. Comma-separated for multiple. (required) |
| `require` | `"any"` (default) or `"all"`. Whether user needs any or all permissions. |
| `negate` | If present, inverts the check (shows content if user LACKS permission). |

### Security Note

Content is completely omitted from the DOM if the permission check fails. Unauthorized users cannot inspect page source to see hidden content.

## Live Code Examples

The `<example>` element provides live, editable code examples with output.

### Basic Usage

```html
<example>
log('Hello, World!');
</example>
```

### Available Functions

| Function | Description |
|----------|-------------|
| `log(...)` | Output text/values (like console.log) |
| `add(...)` | Add elements to output |
| `br()` | Add a line break |
| `start(tag)` | Start building an element |
| `tag(name)` | Alias for start() |
| `E(nodeName)` | Create a FOAM element |

### Examples

**Simple output:**

```html
<example>
log('The answer is:', 6 * 7);
</example>
```

**Multiple lines:**

```html
<example>
log('Line 1');
log('Line 2');
log('Sum:', 1 + 2 + 3);
</example>
```

**Building elements:**

```html
<example>
start('div').
  style({color: 'blue', fontWeight: 'bold'}).
  add('Styled text').
end();
</example>
```

**Using FOAM classes:**

```html
<example>
foam.CLASS({
  name: 'Person',
  properties: ['name', 'age']
});

var p = Person.create({name: 'John', age: 30});
log('Name:', p.name);
log('Age:', p.age);
</example>
```

### Code Editing

The code in examples is editable. Changes are executed automatically, allowing readers to experiment with the code.

## Combining Features

These features can be combined for rich documentation:

```html
<tocconfig index></tocconfig>

<!-- Glossary definitions -->
<def term="DAO" definition="Data Access Object."></def>
<def term="MDAO" definition="In-memory DAO implementation."></def>

<!-- Search and navigation -->
Search: <search></search>
<searchcount></searchcount>
<toc></toc>

<!-- Content sections -->
<section1 title="Introduction">
  <p>This guide covers <term term="DAO"></term> usage in FOAM.</p>
</section1>

<section2 title="Basic Usage">
  <example>
  var dao = foam.dao.ArrayDAO.create();
  log('Created DAO');
  </example>
</section2>

<section2 title="Advanced Topics">
  <permissioned permission="developer">
    <p>Internal implementation details...</p>
  </permissioned>
</section2>

<!-- Collected glossary at end -->
<glossary></glossary>
```

## Embedding FOAM Classes

The `<foam>` tag allows embedding any FOAM class directly in markdown.

### Basic Usage

```html
<foam class="foam.u2.DetailView" data="myObject"></foam>
```

### Syntax

```html
<foam class="fully.qualified.ClassName" attribute1="value1" attribute2="value2"></foam>
```

The `class` attribute specifies the FOAM class to instantiate. All other attributes are passed as constructor arguments to the class.

### Examples

**Embed an animated clock:**

```html
<foam class="foam.core.reflow.Clock" x=110 y=110></foam>
```

**Embed a custom view:**

```html
<foam class="com.myapp.MyCustomView"></foam>
```

**Pass properties:**

```html
<foam class="foam.u2.TextField" data="initialValue" placeholder="Enter text..."></foam>
```

**Embed a controller:**

```html
<foam class="com.myapp.DashboardController" mode="compact"></foam>
```

### Use Cases

- Embed interactive widgets in documentation
- Include application components in help pages
- Create live demos of FOAM views
- Build hybrid static/dynamic documents

### Error Handling

If the specified class is not found, the tag displays an error message:

```
UNKNOWN CLASS: some.invalid.ClassName
```

## Quick Reference

| Element | Purpose |
|---------|---------|
| `<tocconfig index>` | Enable section numbering |
| `<toc>` | Render table of contents |
| `<h1>` - `<h4>` | Heading levels |
| `<section1>` - `<section4>` | Searchable section levels |
| `<search>` | Search input field |
| `<searchcount>` | Section count display |
| `<def>` | Define a glossary term |
| `<term>` | Reference a glossary term |
| `<glossary>` | Render all definitions |
| `<permissioned>` | Permission-gated content |
| `<example>` | Live code example |
| `<include>` | Include another document |

---

**End of Extended Features Documentation**
