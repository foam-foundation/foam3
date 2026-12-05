<flow name="manual:Markdown" category="MANUAL" keywords="knowledge" spid="foam" description="FLOW Markdown guide: headings, text formatting, lists, links, images, code blocks and tables supported by the markdown command."/>

# FLOW Markdown - Supported Features

This document demonstrates all the markdown features supported by the FLOW Markdown command.

## Headings

# Heading 1
## Heading 2
### Heading 3
#### Heading 4
##### Heading 5
###### Heading 6

Note: H1 and H2 headings automatically include a horizontal rule below them.

## Text Formatting

**Bold text using double asterisks**

__Bold text using double underscores__

*Italic text using single asterisk*

_Italic text using single underscore_

~~Strikethrough text using double tildes~~

`Inline code using backticks`

You can also combine formatting: **bold with _nested italic_** text.

## Code Blocks

Fenced code blocks with language specification:

```javascript
function greet(name) {
  console.log("Hello, " + name + "!");
  return true;
}
```

```python
def calculate_sum(a, b):
    return a + b
```

```
Plain text code block without language
```

## Lists

### Unordered Lists

Using hyphens:
- First item
- Second item
- Third item

Using asterisks:
* Alpha
* Beta
* Gamma

Using plus signs:
+ Red
+ Green
+ Blue

### Nested Lists

- Top level item
    - Nested item 1
    - Nested item 2
        - Deeply nested item
- Another top level item

### Ordered Lists

1. First step
2. Second step
3. Third step

Starting from a different number:
5. Fifth item
6. Sixth item
7. Seventh item

### Mixed Lists

1. Ordered item one
    - Nested unordered
    - Another nested
2. Ordered item two

## Blockquotes

> This is a blockquote.
> It can span multiple lines.
> 
> And contain multiple paragraphs.

> Single line blockquote

## Horizontal Rules

Three or more hyphens:

---

Three or more asterisks:

***

Three or more underscores:

___

## Links

[FOAM3 Repository](https://github.com/kgrgreer/foam3)

[Google](https://www.google.com)

[Link with no protocol](example.com)

## Images

![FOAM Logo](https://via.placeholder.com/150x50/0066cc/ffffff?text=FOAM)

![Placeholder Image](https://via.placeholder.com/300x200)

![Image with title](https://via.placeholder.com/200 "This is a title")

## Tables

Basic table:

| Header 1 | Header 2 | Header 3 |
|----------|----------|----------|
| Cell 1   | Cell 2   | Cell 3   |
| Cell 4   | Cell 5   | Cell 6   |

Table with alignment:

| Left Aligned | Center Aligned | Right Aligned |
|:-------------|:--------------:|--------------:|
| Left         | Center         | Right         |
| Text         | Text           | Text          |
| 1            | 2              | 3             |

Table with complex content:

| Feature | Supported | Notes |
|---------|:---------:|-------|
| Bold | ✓ | Use `**` or `__` |
| Italic | ✓ | Use `*` or `_` |
| Code | ✓ | Use backticks |

## HTML Support

### HTML Comments

<!-- This is an HTML comment and won't be visible -->

Comments are parsed but not rendered in the output.

### Block-Level HTML

<div class="custom-container" id="main">
  This is a custom div with attributes.
</div>

<section style="background: #f0f0f0; padding: 20px;">
  A styled section element.
</section>

Self-closing tags:
<br/>
<hr/>

### Inline HTML

This paragraph contains <span style="color: red;">red text</span> and <strong>bold HTML</strong>.

You can use <code>inline code tags</code> and <em>emphasis tags</em>.

Boolean attributes work too: <input type="checkbox" checked disabled/>

### Nested HTML

<div class="outer">
  <div class="inner">
    <p>Nested HTML elements</p>
  </div>
</div>

## Complex Examples

### Mixing Markdown and HTML

<div style="border: 2px solid blue; padding: 10px;">

# Markdown Heading Inside HTML

This **markdown** formatting works _inside_ HTML blocks!

- List item 1
- List item 2

</div>

### Table with Formatted Content

| Syntax | Output | Description |
|--------|--------|-------------|
| `**bold**` | **bold** | Bold text |
| `*italic*` | *italic* | Italic text |
| `` `code` `` | `code` | Inline code |
| `~~strike~~` | ~~strike~~ | Strikethrough |

### Comprehensive Example

Here's a comprehensive example combining multiple features:

1. **Getting Started**
    - Install FOAM3
    - Read the [documentation](https://github.com/kgrgreer/foam3)
    - Write your first app
2. **Building Features**
     ```javascript
    foam.CLASS({
      package: 'com.example',
      name: 'MyClass',
      properties: ['name', 'value']
    });
     ```
3. **Testing**
    > Remember to test your code thoroughly!
    > Unit tests are _essential_ for quality.

---

## Escape Sequences

Currently, the parser handles special characters literally. To display markdown syntax as text, you can use code formatting:

- To show asterisks: `**not bold**`
<!-- - To show backticks: `` `code` `` TODO: Doesn't work -->
- To show brackets: `[not a link](url)`

## Limitations and Notes

1. **Inline HTML parsing**: HTML inside inline content is parsed but attributes are extracted as-is
2. **Nested formatting**: Some complex nested formatting may have limitations
3. **Line breaks**: Use blank lines to separate paragraphs
4. **List indentation**: Nested lists require 4 spaces of indentation
5. **Table cell content**: Supports inline markdown formatting within cells

---

## Quick Reference

| Feature | Syntax | Example |
|---------|--------|---------|
| Heading | `# H1` to `###### H6` | # Heading |
| Bold | `**text**` or `__text__` | **bold** |
| Italic | `*text*` or `_text_` | *italic* |
| Code | `` `code` `` | `code` |
| Link | `[text](url)` | [link](url) |
| Image | `![alt](url)` | ![img](image1) |
| Blockquote | `> quote` | > quote |
| List | `- item` or `1. item` | - item |
| HR | `---` or `***` or `___` | --- |
| Strikethrough | `~~text~~` | ~~text~~ |
| HTML | `<b>text</b>` | <b>text</b> |

<!-- | Table | `\| col \|` | \| A \| B \| | TODO: doesn't work -->
 
---

**End of Documentation**

This markdown file showcases all supported features of the FLOW Markdown command.
