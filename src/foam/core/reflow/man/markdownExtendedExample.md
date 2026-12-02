<flow name="manual:ExtendedMarkdownExample" category="MANUAL" description="Sample page using the FLOW Markdown extended tags: table of contents, search, numbered sections and glossary terms." spid="foam" accessLevel="PUBLIC_RO" keywords="knowledge" childLock="true"/>

<tocconfig index></tocconfig>

<span style="font-size: x-large">Sample Extended Markdown</span>

<!-- Search and navigation -->
Search: <search></search>
<searchcount></searchcount>
<toc></toc>

# H1
## H1.1
## H1.2
# H2
## H2.1
### H2.1.1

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

<hint>Hint</hint>
<hint category="hint">Hint</hint>
<hint category="important">Important</hint>
<hint category="warning">Warning</hint>
<hint category="danger">Danger</hint>
<hint category="success">Success</hint>

Can set a title:
<hint category="success" title="My Title">Success</hint>

Can also use GitHub syntax:

> [!WARNING]
> Avoid `-y` once your data matters.

> [!TIP]
> Write each list item on one line.

<section2 title="Advanced Topics">
  <permissioned permission="developer">
    <p>Internal implementation details...</p>
  </permissioned>
</section2>

<!-- Collected glossary at end -->
<glossary>
  <def term="DAO" definition="Data Access Object."></def>
  <def term="MDAO" definition="In-memory DAO implementation."></def>
</glossary>
