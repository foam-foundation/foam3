/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.test',
  name: 'MarkdownViewJSTest',
  extends: 'foam.core.test.JSTest',

  documentation: `
    Renders markdown through MarkdownView and checks the DOM. The first group
    pins behaviour that existing docs rely on, so a grammar change cannot
    quietly break them; the rest covers quotes, table headers, <tabs> and
    <stepper>, which documents migrated from GitBook use, text in angle
    brackets that is no tag, and links to a heading or to another document.
  `,

  requires: [
    'foam.u2.Tabs',
    'foam.u2.markdown.Step',
    'foam.u2.markdown.Stepper',
    'foam.u2.view.MarkdownView'
  ],

  methods: [
    async function runTest(x) {
      var self = this;
      // The view renders through a dynamic(), so its children land a tick later.
      var render = async md => {
        var v = self.MarkdownView.create({ data: md }, x);
        v.write(x.document.body);
        await new Promise(r => setTimeout(r, 50));
        return v;
      };
      var find = (e, test) => {
        if ( test(e) ) return e;
        for ( var c of e.childNodes || [] ) {
          var r = find(c, test);
          if ( r ) return r;
        }
      };
      var q    = (v, sel) => v.el_().querySelector(sel);
      var qa   = (v, sel) => v.el_().querySelectorAll(sel);
      var text = v => v.el_().innerText;

      // Existing markdown keeps rendering as before.
      var v = await render(
        '# Title\n\nSome **bold**, *italic* and `code` with a [link](https://example.com).\n\n' +
        '- one\n- two\n    - nested\n\n1. first\n2. second\n\n' +
        '| A | B |\n|---|---|\n| **x** | y |\n\n```js\nlet a = 1;\n```\n\n---\n\n![alt](images/a.png)\n');
      x.test(q(v, 'h1') && q(v, 'h1').innerText.trim() == 'Title', 'heading renders');
      x.test(q(v, '.mdParagraph strong') && q(v, '.mdParagraph em') && q(v, '.mdParagraph code'), 'inline bold, italic and code render');
      // Reflow's Link sets href after an async flow lookup, so check the anchor and its text.
      x.test(q(v, 'a') && q(v, 'a').innerText.trim() == 'link', 'link renders');
      x.test(qa(v, 'ul li').length >= 3, 'list with a 4-space nested item renders all items, got ' + qa(v, 'ul li').length);
      x.test(qa(v, 'ol li').length == 2, 'ordered list renders');
      x.test(q(v, 'td strong'), 'table body cells take inline markdown');
      x.test(q(v, 'pre code') && q(v, 'pre code').innerText.indexOf('let a = 1;') != -1, 'code block renders');
      // The inline-code style (small, grey background) must not reach the code inside a block.
      x.test(q(v, '.mdParagraph code.foam-u2-view-MarkdownView-inlineCode') && ! q(v, 'pre code.foam-u2-view-MarkdownView-inlineCode'), 'only inline code takes the inlineCode class');
      x.test(q(v, 'hr'), 'horizontal rule renders');
      x.test(q(v, 'img[src="images/a.png"]'), 'block image renders');
      x.test(text(v).indexOf('**') == -1 && text(v).indexOf('](') == -1, 'no markdown syntax shows as text');
      v.remove();

      // A bullet wrapped onto a second line, indented or not, is still one
      // bullet: "compare the results" must not drop into a paragraph between them.
      v = await render(
        '- **Build the dataset** (lessons 0–5): credentials,\n  generating samples\n' +
        '- **Train and measure**: fine-tune it,\ncompare the results\n\n' +
        '1. first line\n   second line\n2. two\n    - nested\n');
      var bullets = q(v, 'ul') ? q(v, 'ul').querySelectorAll(':scope > li') : [];
      x.test(bullets.length == 2, 'wrapped bullets stay two bullets, got ' + bullets.length);
      x.test(! q(v, '.mdParagraph'), 'no continuation line becomes a paragraph');
      x.test(bullets[0] && bullets[0].innerText.indexOf('credentials, generating samples') != -1, 'an indented continuation joins its bullet with a space');
      x.test(bullets[1] && bullets[1].innerText.indexOf('fine-tune it, compare the results') != -1, 'an unindented continuation joins its bullet');
      x.test(qa(v, 'ol > li').length == 2 && qa(v, 'ol > li')[0].innerText.indexOf('first line second line') != -1, 'an ordered item continues on its next line');
      x.test(q(v, 'ol li ul li') && q(v, 'ol li ul li').innerText.trim() == 'nested', 'a 4-space "- " line is still a nested list');
      v.remove();

      v = await render('<hint category="warning">\nRead **this** first.\n</hint>\n');
      x.test(q(v, '.foam-u2-markdown-Hint strong'), 'a multi-line hint parses its markdown');
      v.remove();

      // A heading styled letter by letter, with its closing tag on the next
      // line: the text after the last span must stay in the heading's line,
      // not drop into a paragraph of its own.
      v = await render('<h1>The <x style="color:red">R</x>eactive <span style="color:red">E</span>ditor for <span style="color:gray">FLOW</span> documents.\n</h1>\n');
      x.test(q(v, 'h1') && ! q(v, 'h1 .mdParagraph'), 'text before a closing tag on the next line is no paragraph');
      x.test(q(v, 'h1') && q(v, 'h1').innerText.trim().replace(/ +/g, ' ') == 'The Reactive Editor for FLOW documents.', 'the heading reads as one line, got ' + JSON.stringify(q(v, 'h1') && q(v, 'h1').innerText));
      v.remove();

      // Spans written one per line inside a div: the indentation between
      // them is whitespace, not a paragraph, so they read "hello there".
      v = await render('<div>\n  <span>hello</span>\n  <span>there</span>\n</div>\n');
      var d = q(v, 'div div');
      x.test(d && ! d.querySelector('.mdParagraph'), 'whitespace between tags makes no paragraph');
      x.test(d && d.innerText.trim().replace(/ +/g, ' ') == 'hello there', 'the spans share one line, got ' + JSON.stringify(d && d.innerText));
      v.remove();

      // Text sharing a line with a nested tag stays on that line, as **bold**
      // does; only whole lines after it become paragraphs.
      v = await render('<div>\nthis is a <b>test</b> **foo**bar\n\nSecond line.\n</div>\n');
      d = q(v, 'div div');
      var ps = d ? d.querySelectorAll('.mdParagraph') : [];
      x.test(d && d.innerText.split('\n')[0].trim() == 'this is a test foobar', 'text around an inline tag stays on its line, got ' + JSON.stringify(d && d.innerText));
      x.test(d && d.querySelector('b') && d.querySelector('strong'), 'the tag and inline markdown both render');
      x.test(ps.length == 1 && ps[0].innerText.trim() == 'Second line.', 'a later whole line is a paragraph, got ' + ps.length);
      v.remove();

      // A link target may hold one pair of parentheses, as a flow name does.
      v = await render('See [the guide](Client Programs (DOC)) for more.\n');
      var a = q(v, 'a');
      x.test(a && a.innerText.trim() == 'the guide', 'a link whose target has parentheses renders');
      x.test(text(v).replace(/\s+/g, ' ').trim() == 'See the guide for more.', 'text around it is kept, got ' + JSON.stringify(text(v)));
      v.remove();

      v = await render('[a](https://example.com/x) (note)\n');
      x.test(q(v, 'a') && text(v).indexOf('(note)') != -1, 'a link followed by a bracketed note keeps the note as text');
      v.remove();

      // Inside a hint, a markdown link and an inline icon stay in the sentence.
      v = await render('<hint category="hint">\nVisit [this page](Some Flow (DOC)) and click ![icon](images/i.png) to go on.\n</hint>\n');
      var hp = q(v, '.foam-u2-markdown-Hint .mdParagraph');
      x.test(hp && hp.querySelector('a') && hp.querySelector('img'), 'link and icon render inside one paragraph of the hint');
      x.test(hp && hp.innerText.replace(/\s+/g, ' ').trim() == 'Visit this page and click to go on.', 'the sentence keeps its spaces, got ' + JSON.stringify(hp && hp.innerText));
      v.remove();

      // A quote holds markdown, and a bare ">" separates its paragraphs.
      v = await render('> A **bold** word.\n>\n> Second paragraph with ![icon](images/i.png) inline.\n');
      x.test(qa(v, 'blockquote').length == 1, 'the bare ">" line keeps one quote, got ' + qa(v, 'blockquote').length);
      x.test(q(v, 'blockquote strong'), 'bold inside a quote renders');
      x.test(q(v, 'blockquote img[src="images/i.png"]'), 'an image inside a quote renders');
      x.test(qa(v, 'blockquote .mdParagraph').length == 2, 'the quote holds two paragraphs');
      x.test(text(v).indexOf('>') == -1 && text(v).indexOf('**') == -1, 'no ">" or "**" shows as text');
      v.remove();

      v = await render('> plain quote\n');
      x.test(q(v, 'blockquote') && q(v, 'blockquote').innerText.trim() == 'plain quote', 'a one-line quote still renders');
      v.remove();

      // A GitHub alert ("> [!WARNING]") renders as a hint of the matching category.
      for ( var [ marker, cls, title ] of [
        [ 'NOTE', 'hint', 'Note' ], [ 'TIP', 'success', 'Tip' ], [ 'IMPORTANT', 'important', 'Important' ],
        [ 'WARNING', 'warning', 'Warning' ], [ 'caution', 'danger', 'Caution' ]
      ] ) {
        v = await render('> [!' + marker + ']\n> Avoid **this**.\n');
        var h = q(v, '.foam-u2-markdown-Hint');
        var t = q(v, '.foam-u2-markdown-Hint-title');
        x.test(h && h.classList.contains('foam-u2-markdown-Hint-' + cls), '[!' + marker + '] renders a ' + cls + ' hint');
        x.test(t && t.innerText.trim() == title, '[!' + marker + '] is titled ' + title + ', got ' + JSON.stringify(t && t.innerText));
        x.test(! q(v, 'blockquote') && text(v).indexOf('[!') == -1, '[!' + marker + '] shows no quote and no marker');
        v.remove();
      }

      v = await render('> [!TIP]\n> See [the guide](Some Flow (DOC)).\n>\n> - one\n> - two\n');
      x.test(q(v, '.foam-u2-markdown-Hint a') && qa(v, '.foam-u2-markdown-Hint li').length == 2, 'an alert holds a link and a list');
      v.remove();

      // A hint with no title shows only its text; title="..." adds the line.
      v = await render('<hint category="warning">\nRead this.\n</hint>\n');
      x.test(text(v).trim() == 'Read this.', 'a hint with no title shows no title, got ' + JSON.stringify(text(v)));
      v.remove();

      v = await render('<hint category="warning" title="Heads up">\nRead this.\n</hint>\n');
      // The tag's attributes are set after the hint renders, so the title text lands a tick later.
      await new Promise(r => setTimeout(r, 50));
      t = q(v, '.foam-u2-markdown-Hint-title');
      x.test(t && t.innerText.trim() == 'Heads up', 'title="Heads up" shows as the title');
      x.test(! v.el_().querySelector('.foam-u2-markdown-Hint').hasAttribute('title'), 'the title is no DOM attribute, so no hover tooltip');
      v.remove();

      v = await render('> [!FOO]\n> text\n');
      x.test(q(v, 'blockquote') && ! q(v, '.foam-u2-markdown-Hint'), 'an unknown marker stays a quote');
      v.remove();

      // Header cells take inline markdown like body cells.
      v = await render('| **Type** | Plain | |\n|---|---|---|\n| a | b | c |\n');
      var ths = qa(v, 'th');
      x.test(ths.length == 3, 'three header cells, got ' + ths.length);
      x.test(ths[0].querySelector('strong') && ths[0].innerText.trim() == 'Type', 'a bold header cell shows bold without asterisks');
      x.test(ths[1].innerText.trim() == 'Plain', 'a plain header cell is unchanged');
      x.test(ths[2].innerText.trim() == '', 'an empty header cell renders empty');
      v.remove();

      // A header row of only empty cells means no header: every row is data.
      v = await render('| | |\n|---|---|\n| Term | Meaning |\n| Other | More |\n');
      x.test(! q(v, 'thead') && ! q(v, 'th'), 'an all-empty header row renders no header');
      x.test(qa(v, 'tbody tr').length == 2, 'both rows stay data rows, got ' + qa(v, 'tbody tr').length);
      v.remove();

      // <tabs>: one button per <tab label>, the first shown, markdown inside.
      v = await render('<tabs>\n<tab label="One">\nFirst **tab**.\n</tab>\n\n<tab label="Two">\nSecond tab.\n</tab>\n</tabs>\n');
      // Each label is set by the tag's attributes after the tab renders, so it lands a tick later.
      await new Promise(r => setTimeout(r, 50));
      var tabs = find(v, e => self.Tabs.isInstance(e));
      x.test(tabs, '<tabs> renders a Tabs view');
      var buttons = tabs ? [...tabs.el_().querySelectorAll('.foam-u2-Tabs-tab')] : [];
      x.test(buttons.map(b => b.innerText.trim()).join('|') == 'One|Two', 'tab labels come from the label attribute, got ' + buttons.map(b => b.innerText.trim()).join('|'));
      x.test(tabs && tabs.selected && tabs.selected.label == 'One', 'the first tab starts selected');
      x.test(tabs && tabs.el_().querySelector('strong'), 'markdown inside a tab renders');
      if ( buttons[1] ) buttons[1].click();
      await new Promise(r => setTimeout(r, 20));
      x.test(tabs && tabs.selected && tabs.selected.label == 'Two', 'clicking a tab selects it');
      v.remove();

      // <stepper>: one numbered Step per <step>, markdown inside.
      v = await render('<stepper>\n<step>\n\n### First\n\nDo this.\n</step>\n\n<step>\n\n### Second\n\nThen that.\n</step>\n</stepper>\n');
      var stepper = find(v, e => self.Stepper.isInstance(e));
      x.test(stepper, '<stepper> renders a Stepper');
      var steps = stepper ? [...stepper.el_().children].filter(c => c.classList.contains('foam-u2-markdown-Step')) : [];
      x.test(steps.length == 2, 'two steps, got ' + steps.length);
      x.test(steps[0] && steps[0].querySelector('h3') && steps[0].querySelector('h3').innerText.trim() == 'First', 'a heading inside a step renders');
      x.test(steps[0] && getComputedStyle(steps[0], '::before').content.indexOf('counter(step)') != -1, 'the step number is drawn by the CSS counter');
      v.remove();

      // An icon in a sentence stays on the line of text.
      v = await render('Click the ![icon](images/i.png) button.\n');
      var img = q(v, '.mdParagraph img');
      x.test(img && getComputedStyle(img).display == 'inline', 'an image inside a paragraph is inline, got ' + ( img && getComputedStyle(img).display ));
      v.remove();

      // SVG names are case-sensitive, so <linearGradient> must keep its capital
      // G; lowercased, the browser does not know it and the fill finds no gradient.
      v = await render(
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 150' width='300' height='150'>\n" +
        "<defs>\n<linearGradient id='gradK'><stop offset='0%' stop-color='#2e8b57'/><stop offset='100%' stop-color='#1b5e3a'/></linearGradient>\n</defs>\n" +
        "<path d='M50,100 C70,50 100,50 120,100 Z' style='fill: url(#gradK)'/>\n" +
        "</svg>\n");
      var grad = q(v, 'svg defs > *');
      x.test(grad && grad.localName == 'linearGradient', 'an SVG element keeps its camel-case name, got ' + ( grad && grad.localName ));
      x.test(grad instanceof SVGLinearGradientElement, 'the browser recognises it as a gradient');
      var path = q(v, 'svg path');
      x.test(path && path.namespaceURI == 'http://www.w3.org/2000/svg', 'elements inside an <svg> are in the SVG namespace');
      v.remove();

      // A style value may itself hold colons, as in url(http://...).
      v = await render('<div style="background-image: url(http://example.com/a.png); color: red">x</div>\n');
      var styled = q(v, '[style*="color"]');
      var bg     = styled && styled.style.backgroundImage;
      x.test(bg && bg.indexOf('http://example.com/a.png') != -1, 'a style value with a colon inside is kept whole, got ' + JSON.stringify(bg));
      x.test(styled && styled.style.color == 'red', 'the declaration after it still applies');
      v.remove();

      // Scenario: angle brackets in a sentence and in inline code.
      // "<name>" and "<= 10" are text. They used to be read as the start of
      // a tag, and the rest of the page was dropped.
      v = await render([
        'Send `D,Q,<name>,0,<product>` as the first line.',
        '',
        'Amounts must be <= 10 and <name> is the file name.',
        '',
        'Last paragraph.',
        ''
      ].join('\n'));
      x.test(q(v, 'code') && q(v, 'code').innerText == 'D,Q,<name>,0,<product>', 'inline code keeps its angle brackets, got ' + JSON.stringify(q(v, 'code') && q(v, 'code').innerText));
      x.test(text(v).indexOf('must be <= 10 and <name> is the file name.') != -1, 'a bare "<" and a <word> in a sentence show as text, got ' + JSON.stringify(text(v)));
      x.test(text(v).indexOf('Last paragraph.') != -1, 'the page after the angle brackets still renders');
      v.remove();

      // Scenario: forty unclosed "<word>" texts on one page.
      // A guide that writes List<String> all over: each is settled where it
      // stands, so the page still parses at once.
      var generics = [];
      for ( var i = 0 ; i < 40 ; i++ ) generics.push('A List<String> named n' + i + '.');
      v = await render(generics.join('\n\n') + '\n');
      x.test(qa(v, '.mdParagraph').length == 40 && text(v).indexOf('A List<String> named n39.') != -1, 'forty <word> texts render as forty paragraphs, got ' + qa(v, '.mdParagraph').length);
      v.remove();

      // Scenario: angle brackets inside a step.
      // A step's body is split at every tag; inline code and a code fence in
      // it are not searched for tags.
      v = await render([
        '<stepper>',
        '<step>',
        '',
        '### First',
        '',
        'Send `D,Q,<name>,0,<product>` first.',
        '',
        '```',
        'H,<date>,<count>',
        '<b>not bold</b>',
        '```',
        '</step>',
        '',
        '<step>',
        '',
        '### Second',
        '',
        'Then wait.',
        '</step>',
        '</stepper>',
        '',
        'After the steps.',
        ''
      ].join('\n'));
      stepper = find(v, e => self.Stepper.isInstance(e));
      steps = stepper ? [...stepper.el_().children].filter(c => c.classList.contains('foam-u2-markdown-Step')) : [];
      x.test(steps.length == 2, 'both steps render when the first holds angle brackets, got ' + steps.length);
      x.test(steps[0] && steps[0].querySelector('.mdParagraph code') && steps[0].querySelector('.mdParagraph code').innerText == 'D,Q,<name>,0,<product>', 'inline code inside a step keeps its angle brackets');
      var pre = steps[0] && steps[0].querySelector('pre code');
      x.test(pre && pre.innerText.indexOf('H,<date>,<count>') != -1 && pre.innerText.indexOf('<b>not bold</b>') != -1, 'a code fence inside a step shows its tags as text, got ' + JSON.stringify(pre && pre.innerText));
      x.test(pre && ! pre.querySelector('b'), 'a tag inside a code fence is not rendered');
      x.test(text(v).indexOf('After the steps.') != -1, 'the page after the stepper still renders');
      v.remove();

      // Scenario: an unclosed "<name>" inside a hint.
      // It is text: it does not take the hint's own closing tag as its end.
      v = await render([
        '<hint category="hint">',
        'Use the <name> of the file here.',
        '</hint>',
        '',
        'After the hint.',
        ''
      ].join('\n'));
      var hint = q(v, '.foam-u2-markdown-Hint');
      x.test(hint && hint.innerText.replace(/\s+/g, ' ').indexOf('Use the <name> of the file here.') != -1, 'a <word> inside a hint shows as text, got ' + JSON.stringify(hint && hint.innerText));
      x.test(text(v).indexOf('After the hint.') != -1, 'the page after the hint still renders');
      v.remove();

      // Scenario: tags closed in the wrong order.
      // A closing tag closes only the tag of its own name. Here "</b>" does
      // not close "<i>", so "<i>" is text inside the bold, and the "</i>"
      // left over after it is text too.
      v = await render([
        '<b>one <i>two</b> three</i>',
        '',
        'After the tags.',
        ''
      ].join('\n'));
      x.test(q(v, 'b') && q(v, 'b').innerText == 'one <i>two', 'a tag closed by another tag\'s closing tag shows as text, got ' + JSON.stringify(q(v, 'b') && q(v, 'b').innerText));
      x.test(! q(v, 'i') && text(v).indexOf('three</i>') != -1, 'the closing tag left over shows as text, got ' + JSON.stringify(text(v)));
      x.test(text(v).indexOf('After the tags.') != -1, 'the page after the mismatched tags still renders');
      v.remove();

      // Set-up for the three link scenarios. A click must not reach the
      // browser's own navigation when the link is handled here; this listener records that and then stops the
      // navigation either way, so a failing check cannot leave the test page.
      var prevented;
      var guard = function(e) { prevented = e.defaultPrevented; e.preventDefault(); };
      x.document.addEventListener('click', guard);
      var loaded = [];
      var flows  = foam.dao.ArrayDAO.create({ of: foam.core.reflow.Flow }, x);
      await flows.put(foam.core.reflow.Flow.create({ name: 'Support and Contacts' }, x));
      var linkX  = x.createSubContext({ flowDAO: flows, eval_: function(cmd) { loaded.push(cmd); } });
      var renderIn = async (md, ctx) => {
        var mv = self.MarkdownView.create({ data: md }, ctx);
        mv.write(x.document.body);
        await new Promise(r => setTimeout(r, 100));
        return mv;
      };

      // Scenario: a link to another document by its flow name.
      // The click loads that flow. The browser used to follow the href as
      // well and show a 404 page.
      v = await renderIn([
        'See [the contacts](Support and Contacts).',
        ''
      ].join('\n'), linkX);
      prevented = undefined;
      q(v, 'a').click();
      x.test(loaded.join() == 'load("Support and Contacts")', 'a link by flow name loads the flow, got ' + JSON.stringify(loaded));
      x.test(prevented === true, 'and the browser does not follow the href to a 404, defaultPrevented=' + prevented);
      v.remove();

      // Scenario: a link to a heading of the same page.
      // The click scrolls to the heading. The browser used to set the page
      // hash, which the application reads as a route.
      v = await renderIn([
        '[Go to part two](#part-two)',
        '',
        '# Part one',
        '',
        'Text.',
        '',
        '## Part two',
        '',
        'More text.',
        ''
      ].join('\n'), linkX);
      var target = x.document.getElementById('part-two');
      x.test(target, 'the heading has the id the link names');
      var scrolled = false;
      if ( target ) target.scrollIntoView = function() { scrolled = true; };
      prevented = undefined;
      q(v, 'a').click();
      x.test(scrolled, 'a link to a heading scrolls the heading into view');
      x.test(prevented === true, 'and the page hash is left alone, defaultPrevented=' + prevented);
      v.remove();

      // Scenario: a "#" link that names no heading.
      // It is an application route and still goes to the browser.
      v = await renderIn([
        '[Open the menu](#someMenu)',
        ''
      ].join('\n'), linkX);
      prevented = undefined;
      q(v, 'a').click();
      x.test(prevented === false, 'a "#" link that names no heading is left to the browser, defaultPrevented=' + prevented);
      v.remove();
      x.document.removeEventListener('click', guard);

      // Scenario: names with underscores, as an AI agent writes file and column names.
      // An underscore inside a word is part of the word, so nothing between two
      // such names turns italic, and the list under them still renders.
      v = await render('Read my_report_2026.csv with load_file:\n- first_name\n- amount\n');
      x.test(! q(v, 'em'), 'an underscore inside a word starts no italics, got ' + JSON.stringify(text(v)));
      x.test(text(v).indexOf('my_report_2026.csv with load_file') != -1, 'the names keep their underscores');
      x.test(qa(v, 'ul li').length == 2 && qa(v, 'ul li')[0].innerText.trim() == 'first_name', 'the list under them renders, got ' + qa(v, 'ul li').length + ' items');
      v.remove();

      // Scenario: an asterisk with no partner in a line, such as "5 * 3".
      // Emphasis never reaches past the paragraph, so the list keeps its items
      // and a word between underscores still turns italic.
      v = await render('Costs 5 * 3 per row.\n- a *b* c\n- _d_\n');
      x.test(qa(v, 'ul li').length == 2, 'a lone asterisk does not swallow the list, got ' + qa(v, 'ul li').length + ' items');
      x.test(qa(v, 'ul li em').length == 2, 'italics inside the list items still render');
      v.remove();

      // Scenario: emphasis wrapped over two lines of one paragraph keeps working.
      v = await render('Some **bold\nacross lines** here.\n');
      x.test(q(v, 'strong') && q(v, 'strong').innerText.replace(/\s+/g, ' ') == 'bold across lines', 'bold across a soft line break keeps the space, got ' + JSON.stringify(q(v, 'strong') && q(v, 'strong').innerText));
      v.remove();

      // Scenario: an underscore at the end of a word, inside italics, or next to an accented letter.
      v = await render('Use snake_case_ here _x_.\n');
      x.test(qa(v, 'em').length == 1 && q(v, 'em').innerText == 'x' && text(v).indexOf('snake_case_ here') != -1, 'a word ending in "_" opens no italics, got ' + JSON.stringify(text(v)));
      v.remove();
      v = await render('Then *load_file* runs.\n');
      x.test(q(v, 'em') && q(v, 'em').innerText == 'load_file', 'an underscored name inside italics stays whole, got ' + JSON.stringify(q(v, 'em') && q(v, 'em').innerText));
      v.remove();
      v = await render('Columns date_échéance et montant_dû.\n');
      x.test(! q(v, 'em') && text(v).indexOf('date_échéance et montant_dû') != -1, 'accented letters count as word letters, got ' + JSON.stringify(text(v)));
      v.remove();
    }
  ]
});
