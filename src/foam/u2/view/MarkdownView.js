/**
 * @license
 * Copyright 2023 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.view',
  name: 'ClosedTagName',
  extends: 'foam.parse.ParserDecorator',

  documentation: `
    Parses a tag name with its delegate and succeeds only when a closing tag
    of that name, "</name>", occurs later in the input. Its value is the name.

    This is a speed guard for MarkdownView, not a rule of the language.
    Without it a "<name>" that is never closed would have the whole rest of
    the enclosing content parsed as its body before failing at the end, and
    each "<other>" met on the way would do the same inside it: a page that
    writes List<String> forty times took minutes to parse.
  `,

  methods: [
    function parse(ps, obj) {
      ps = ps.apply(this.p, obj);
      if ( ! ps ) return undefined;
      return ps.str[0].indexOf('</' + ps.value + '>', ps.pos) == -1 ? undefined : ps;
    },

    function toString() { return 'closedTagName(' + this.SUPER() + ')'; }
  ]
});


foam.CLASS({
  package: 'foam.u2.view',
  name: 'MarkdownView',
  extends: 'foam.u2.View',

  documentation: 'Markdown parser and renderer with full CommonMark support including HTML',

  exports: [ 'markdownContext' ],

  requires: [
    'foam.u2.markdown.Hint',
    'foam.u2.markdown.HintCategory'
  ],

  imports: [
    'document',
    'window'
  ],

  css: `
    << a {
      color: $link;
    }
    << {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    <<codeBlock {
      background: $backgroundTertiary;
      border-radius: 6px;
      padding: 16px;
      margin: 0;
      text-wrap: auto;
    }
    /* An unstyled code span in a sentence, such as "set flags to web", showed
       larger than the words around it and with nothing to mark it as code.
       A smaller size on the code-block grey sets it apart without crowding
       the line. The class keeps this off the code inside a code block. */
    <<inlineCode {
      background: $backgroundTertiary;
      border-radius: 6px;
      font-size: 85%;
      padding: 0.2em 0.4em;
    }
    /* A quote holds blocks just as the page does. Without the page's gap,
       two paragraphs in one quote run together and read as one. */
    << blockquote {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    << hr {
      color: $borderDefault;
      margin: 1rem 0 0 0;
      border: 1px solid;
    }
    /* The app-wide reset makes every img a block, which pushed a button icon
       in "Click the [icon] button" onto a line of its own. */
    << .mdParagraph img {
      display: inline;
      vertical-align: middle;
    }
    /* Screenshots are taken on high-density screens, often 1600px or wider;
       at full size one fills the page and the text around it is lost. */
    << img {
      max-width: min(100%, 800px);
    }
    /* A tab set in a document reads as one card, so its content is not
       mistaken for the text that follows it. */
    << .foam-u2-Tabs {
      border: 1px solid $borderLight;
      border-radius: 8px;
      overflow: hidden;
    }
    << .foam-u2-Tabs-content {
      padding: 16px;
    }
  `,

  grammars: [
    {
      name: 'markdownGrammar',
      language: 'foam.parse.Parsers',

      symbols: function() {
        return {
          START: repeat(sym('element'), '\n'),

          element: alt(
            sym('codeBlock'),
            sym('heading'),
            sym('horizontalRule'),
            sym('alert'),
            sym('blockquote'),
            sym('table'),
            sym('unorderedList'),
            sym('orderedList'),
            sym('blankLine'),
            sym('paragraph')
          ),

          // HTML support
          htmlComment: seq0(
            '<!--',
              str(repeat(not('-->', anyChar()))),
            '-->'
          ),

          htmlBlock: alt(sym('autoCloseHtmlBlock'), sym('selfClosedTag'), sym('pairedTag')),

          autoCloseHtmlBlock: seq(
            '<',
            'img',
            sym('htmlAttributes'),
            '>'
          ),

          selfClosedTag: seq(
            '<',
            str(sym('htmlTagName')),
            sym('htmlAttributes'),
            '/>'
          ),

          pairedTag: seq(
            '<',
            sym('closedTagName'),
            sym('htmlAttributes'),
            '>',
            sym('htmlContent'),
            '</',
            str(sym('htmlTagName')),
            '>'
          ),

          closedTagName: foam.u2.view.ClosedTagName.create({ p: str(sym('htmlTagName')) }),

          // SVG tag names are camel case, e.g. <linearGradient>.
          htmlTagName: repeat(alt(range('0','9'), range('a', 'z'), range('A', 'Z')), null, 1),

          htmlAttributes: repeat(seq(
            repeat(chars(' \t')),
            sym('htmlAttribute')
          )),

          htmlAttribute: seq(
            str(repeat(alt(range('a', 'z'), range('A', 'Z'), range('0', '9'), '-'), null, 1)),
            optional(seq(
              '=',
              alt(
                seq1(1, '"', str(repeat(notChars('"'))), '"'),
                seq1(1, "'", str(repeat(notChars("'"))), "'"),
                str(repeat(notChars(' \t>'), null, 1))
              )
            ))
          ),

          htmlContent: repeat(
            alt(
              sym('htmlBlock'),
              sym('htmlText')
            )
          ),

          // Code is taken whole, so a tag written inside it is not read as one.
          htmlText: str(repeat(alt(sym('codeSpan'), not(alt('</', sym('htmlBlock')), any())), null, 1)),

          codeSpan: substring(alt(
            seq('```', repeat(not('```', anyChar())), '```'),
            seq('`', repeat(notChars('`\n'), null, 1), '`')
          )),

          // Block-level elements
          heading: seq(
            repeat('#', null, 1, 6),
            ' ',
            str(repeat(notChars('\n')))
          ),

          codeBlock: seq(
            '```',
              optional(str(repeat(range('a', 'z')))),
              '\n',
              str(repeat(not('```', anyChar()))),
            '```'
          ),

          horizontalRule: alt(
            repeat('-', null, 3),
            repeat('*', null, 3),
            repeat('_', null, 3)
          ),

          // A GitHub alert is a quote whose first line is only a marker such as
          // "> [!WARNING]". It renders as a <hint> of the matching category,
          // titled as GitHub titles it ("Warning"), so a .md file shows the
          // same callout on GitHub and in the app. NOTE and TIP have no
          // category of their own and borrow HINT and SUCCESS; CAUTION is
          // DANGER. Any other first line leaves a plain quote.
          alert: seq(
            '>',
            optional(' '),
            alt(
              litIC('[!NOTE]',      [ 'HINT',      'Note' ]),
              litIC('[!TIP]',       [ 'SUCCESS',   'Tip' ]),
              litIC('[!IMPORTANT]', [ 'IMPORTANT', 'Important' ]),
              litIC('[!WARNING]',   [ 'WARNING',   'Warning' ]),
              litIC('[!CAUTION]',   [ 'DANGER',    'Caution' ])
            ),
            repeat(' '),
            '\n',
            sym('quoteLines')
          ),

          blockquote: sym('quoteLines'),

          // A bare ">" line is the blank line between two paragraphs of one quote.
          quoteLines: repeat(seq1(2,
            '>',
            optional(' '),
            str(repeat(notChars('\n'))),
          ), '\n', 1),

          unorderedList: repeat(seq(
            alt('- ', '* ', '+ '),
            sym('listItemText'),
            optional(sym('nestedContent'))
          ), '\n', 1),

          orderedList: repeat(seq(
            str(repeat(range('0', '9'), null, 1)),
            '. ',
            sym('listItemText'),
            optional(sym('nestedContent'))
          ), '\n', 1),

          // A bullet wrapped at 80 columns is one bullet: its next line belongs
          // to it whether indented ("  generating samples") or not, unless that
          // line opens another block. A nested "    - item" opens a list, so it
          // still goes to nestedContent.
          listItemText: repeat(sym('inlineContent'), sym('listSoftBreak'), 1),

          listSoftBreak: seq0('\n', repeat(' '), not(sym('blockLineStart'))),

          nestedContent: repeat(seq1(1, '\n    ', str(repeat(notChars('\n')))), null, 1),

          table: seq(
            sym('tableHeader'),
            sym('tableSeparator'),
            repeat(sym('tableRow'), null, 1)
          ),

          tableHeader: seq1(1,
            '|',
            repeat(seq1(0,
              str(repeat(notChars('|\n'))),
              '|'
            ), null, 1),
            '\n'
          ),

          tableSeparator: seq1(1,
            '|',
            repeat(seq1(0,
              str(repeat(alt('-', ':', ' '), null, 1)),
              '|'
            ), null, 1),
            '\n'
          ),

          tableRow: seq1(1,
            '|',
            repeat(seq1(0,
              str(repeat(notChars('|\n'))),
              '|'
            ), null, 1),
            '\n'
          ),

          // A wrapped paragraph is one paragraph: a newline continues it unless
          // the next line opens a different block.
          paragraph: repeat(sym('inlineContent'), sym('softBreak'), 1),

          softBreak: seq1(0, '\n', not(sym('blockLineStart'))),

          blockLineStart: alt(
            '\n', '#', '```', '> ', '- ', '* ', '+ ', '|', '---', '***', '___',
            seq(repeat(range('0', '9'), null, 1), '. ')
          ),

          blankLine: peek('\n'),

          // Inline elements
          inlineContent: repeat(sym('inline'), null, 1),

          inline: alt(
            sym('htmlComment'),
            sym('htmlBlock'),
            sym('image'),
            sym('link'),
            sym('strikethrough'),
            sym('bold'),
            sym('italic'),
            sym('inlineCode'),
            sym('text'),
            sym('literalChar')
          ),

          // A character that opens no markup, such as the "<" of "<= 10" or
          // of a "<name>" that is no tag, is text. Without this the parse
          // stopped there and the rest of the document was not rendered. It is
          // the last alternative so that every kind of markup is tried first.
          literalChar: notChars('\n'),

          htmlInline: seq(
            '<',
            str(repeat(range('a', 'z'), null, 1)),
            sym('htmlAttributes'),
            alt(
              seq('>', sym('htmlInlineContent'), '</', str(repeat(range('a', 'z'), null, 1)), '>'),
              '/>'
            )
          ),

          htmlInlineContent: str(repeat(not(seq('</', str(repeat(range('a', 'z'), null, 1)), '>'), anyChar()))),

          image: seq(
            '![',
              str(repeat(notChars(']'))),
            '](',
              str(repeat(notChars(') '))),
              optional(seq1(1,
                ' "',
                str(repeat(notChars('"'))),
                '"'
              )),
            ')'
          ),

          // The target may hold one pair of parentheses, so a link can name a
          // flow such as [see here](Client Programs (DOC)).
          link: seq(
            '[',
              str(repeat(notChars(']'))),
            '](',
              str(repeat(alt(
                str(seq('(', str(repeat(notChars('()\n'))), ')')),
                notChars('()\n')
              ))),
            ')'
          ),

          strikethrough: seq1(1,
            '~~',
              str(repeat(not('~~', anyChar()), null, 1)),
            '~~'
          ),

          // Emphasis may wrap onto the next line of its paragraph, but never
          // past it, so the "*" of "5 * 3" with no partner leaves the list
          // below as a list.
          bold: seq1(1,
            alt('**', '__'),
              str(repeat(alt(sym('softBreak'), not(alt('**', '__', '\n'), anyChar())), null, 1)),
            alt('**', '__')
          ),

          italic: seq1(1,
            alt('*', '_'),
              str(repeat(alt(sym('softBreak'), sym('word'), not(alt('*', '_', '\n'), anyChar())), null, 1)),
            alt('*', '_')
          ),

          inlineCode: seq1(1,
            '`',
              str(repeat(notChars('`'), null, 1)),
            '`'
          ),

          // A name such as my_report_2026, first_name or snake_case_ is one
          // word: an underscore inside a word or at its end starts no italics,
          // as CommonMark reads it.
          text: str(repeat(alt(
            str(seq(sym('word'), str(repeat('_')))),
            not(alt(chars('*_`~[\n<'), '!['), anyChar())
          ), null, 1)),

          // Letters and digits with single underscores between them, matched
          // as one run so a long word is read once
          word: str(seq(
            str(repeat(sym('wordChar'), null, 1)),
            str(repeat(str(seq('_', str(repeat(sym('wordChar'), null, 1))))))
          )),

          // Accented Latin letters count, so date_échéance is one word too
          wordChar: alt(range('a', 'z'), range('A', 'Z'), range('0', '9'), range('À', 'ɏ'))
        };
      },

      actions: [
        function htmlComment(v) {
          return function() {};
        },

        function htmlAttributes(v) {
          let attrs = {};
          v.forEach(attr => {
            let name  = attr[1][0];
            let value = attr[1][1];
            if ( name ) {
              if ( value ) {
                attrs[name] = value[1];
              } else {
                attrs[name] = true;
              }
            }
          });
          return attrs;
        },

        function autoCloseHtmlBlock(v) {
          return { tagName: v[1], attributes: v[2] };
        },

        function selfClosedTag(v) {
          return { tagName: v[1], attributes: v[2] };
        },

        function pairedTag(v) {
          let tagName = v[1], closingName = v[6];

          // A closing tag closes only the tag of its own name. In
          // "<b>one <i>two</b> three</i>", "</b>" does not close "<i>", so
          // "<i>" is no tag there and shows as text.
          if ( closingName !== tagName ) return foam.parse.ParserWithAction.NO_PARSE;

          return { tagName: tagName, attributes: v[2], content: v[4] };
        },

        function htmlBlock(tag) {
          let tagName    = tag.tagName;
          let attributes = tag.attributes;
          let content    = tag.content;

          return function() {
            let e = this.start(tagName).attrs(attributes);

            if ( attributes.style ) {
              let style = {};
              // Split each declaration at its first colon only, so a value
              // such as url(http://x/a.png) keeps the colons inside it.
              attributes.style.split(';').forEach(s => {
                let i = s.indexOf(':');
                if ( i != -1 ) style[s.substring(0, i).trim()] = s.substring(i + 1).trim();
              });
              e.style(style);
            }

            e.call(content);
          };
        },

        function htmlInline(v) {
          let self       = this;
          let tagName    = v[1];
          let attributes = v[2];
          let closing    = v[3];

          return function() {
            if ( closing === '/>' ) {
              this.add('<' + tagName + attributes + '/>');
            } else {
              let content = self.markdownGrammar.parseString(closing[1]);
              this.add('<' + tagName + attributes + '>' + content + '</' + tagName + '>');
            }
          };
        },

        function nestedContent(v) {
          v = v.join('\n') + '\n';
          let fs = this.markdownGrammar.parseString(v);
          return function() {
            fs.forEach(f => this.call(f));
          };
        },

        function htmlContent(v) {
          // v holds nested tags (functions) and the text between them (strings).
          // The content is markdown, as in <details>, when some text has a line
          // of its own; otherwise it stays plain text, or <b>x</b> would render
          // as a paragraph. In markdown only whole lines are blocks: in
          // "\nthis is a <b>test</b> foobar\n", "this is a " shares the <b>'s
          // line, so it stays inline instead of becoming a paragraph above it.
          // An element with an innerText property, like <example>, takes its
          // text as source.
          let g      = this.markdownGrammar;
          let md     = v.some(p => foam.String.isInstance(p) && /\n\s*\S/.test(p));
          let inline = s => ! s ? null : /\S/.test(s) ? g.parseString(s, 'inlineContent') : function() { this.add(s); };

          let parts = v.map(p => {
            if ( ! foam.String.isInstance(p) ) return p;
            let first = p.indexOf('\n'), last = p.lastIndexOf('\n');
            let head  = md && inline(first == -1 ? p : p.substring(0, first));
            let body  = md && first != -1 && /\S/.test(p.substring(first, last + 1)) && g.parseString(p.substring(first, last + 1));
            let tail  = md && first != -1 && inline(p.substring(last + 1));

            return function() {
              if ( ! md || this.cls_.getAxiomByName('innerText') ) { this.add(p); return; }
              if ( head ) head.call(this);
              if ( body ) body.forEach(f => this.call(f));
              if ( tail ) tail.call(this);
            };
          });

          return function() {
            parts.forEach(f => this.call(f));
          };
        },

        function heading(v) {
          let level = v[0].length, text = v[2];
          return function() { this.start('H' + level).add(text).callIf(level <= 2, function() { this.tag('hr'); }).end(); }
        },

        function codeBlock(v) {
          let self = this;
          let language = v[1] || 'plaintext', text = v[3];
          return function() {
            this.start('pre').
              addClass(self.myClass('codeBlock')).
              start('code').
                addClass('language-' + language).
                add(text);
          };
        },

        function horizontalRule(v) {
          return function() { this.tag('hr'); };
        },

        function alert(v) {
          let self     = this;
          let category = this.HintCategory[v[2][0]], title = v[2][1];
          let fs       = this.markdownGrammar.parseString(v[5].join('\n') + '\n') || [];
          return function() {
            this.start(self.Hint, { category: category, title: title }).call(function() { fs.forEach(f => this.call(f)); });
          };
        },

        function blockquote(v) {
          // A quote holds markdown like the page around it: **bold**, links, images.
          let fs = this.markdownGrammar.parseString(v.join('\n') + '\n') || [];
          return function() {
            this.start('blockquote').call(function() { fs.forEach(f => this.call(f)); });
          };
        },

        function unorderedList(v) {
          return function() {
            this.start('ul').forEach(v, function(item) {
              let title = item[1], nestedContent = item[2];
              this.start('li').call(title).callIf(nestedContent, function() {
                this.start().style({marginLeft: '20px'}).call(nestedContent);
              });
            });
          };
        },

        function orderedList(v) {
          var items = v.map(function(item) { return item[2]; });
          var start = parseInt(v[0][0]) || 1;

          return function() {
            this.start('ol').attrs({start: start}).forEach(v, function(item) {
              let title = item[2], nestedContent = item[3];
              this.start('li').call(title).callIf(nestedContent, function() {
                this.start().style({marginLeft: '20px'}).call(nestedContent);
              });
            });
          };
        },

        function table(v) {
          // Header cells take inline markdown like body cells: | **Type** | shows bold, not asterisks.
          let inline  = this.markdownGrammar.getSymParser('inlineContent');
          let headers = v[0].map(h => inline.parseString(h.trim()) || function() {}), rows = v[2];
          // A header row of empty cells means the table has no header, as in a
          // two-column list of terms and definitions: | | |
          let noHeader = v[0].every(h => ! h.trim());

          let alignments = v[1].map(s => {
            s = s.trim();
            if ( s.startsWith(':') && s.endsWith(':') ) return {'text-align': 'center'};
            if ( s.endsWith(':')   ) return {'text-align': 'right'};
            if ( s.startsWith(':') ) return {'text-align': 'left'};
            return null;
          });

          return function render(el) {
            this.start('table').attrs({border: '1px', cellspacing: 0, cellpadding: 8})
              .callIf(! noHeader, function() {
                this.start('thead')
                  .start('tr')
                    .forEach(headers, function(h, i) {
                      this.start('th').style(alignments[i]).call(h).end();
                    })
                  .end()
                .end();
              })
              .start('tbody')
                .forEach(rows, function(row) {
                  this.start('tr').forEach(row, function (cell, i) {
                    this.start('td').style(alignments[i]).call(cell).end();
                  });
                });
          };
        },

        function tableRow(v) {
          return v.map(c => this.markdownGrammar.getSymParser('inlineContent').parseString(c));
        },

        function paragraph(v) {
          return function() {
            this.start().addClass('p','mdParagraph').call(function() {
              // Wrapped lines rejoin with a space, not a line break.
              v.forEach((line, i) => { if ( i ) this.add(' '); line.call(this); });
            });
          };
        },

        function listItemText(v) {
          return function() {
            // Wrapped lines rejoin with a space, not a line break.
            v.forEach((line, i) => { if ( i ) this.add(' '); line.call(this); });
          };
        },

        function blankLine(v) {
          return function() {};
        },

        function image(v) {
          let alt = v[1], url = v[3], title = v[4] || '';
          return function() {
            this.start('img').attrs({
              src: url,
              alt: alt,
              title: title
            }).end();
          };
        },

        function link(v) {
          let title = v[1], url = v[3];
          return function() { this.start('a').attrs({href: url}).add(title); };
        },

        function strikethrough(v) {
          return function() { this.start('del').add(v); };
        },

        function bold(v) {
          return function() { this.start('strong').add(v); };
        },

        function italic(v) {
          return function() { this.start('em').add(v); };
        },

        function inlineCode(v) {
          let self = this;
          return function() { this.start('code').addClass(self.myClass('inlineCode')).add(v); };
        },

        function text(v) {
          return function() { this.add(v); };
        },

        function literalChar(v) {
          return function() { this.add(v); };
        },

        function inlineContent(v) {
          return function() { v.forEach(e => e.call(this)); }
        }
      ]
    }
  ],

  properties: [
    {
      name: 'markdownContext',
      factory: function() {
        return {};
      }
    },
    {
      class: 'String',
      name: 'data'
    },
    'lastGoodTokens_',
    {
      class: 'String',
      name: 'renderData_'
    }
  ],

  methods: [
    function render() {
      this.SUPER();
      var self = this;

      this.renderData_ = this.data;
      this.onDetach(this.data$.sub(this.updateRender));

      this
        .addClass()
        .add(this.dynamic(function(renderData_) {
          self.markdownContext = undefined;
          var tokens = self.markdownGrammar.parseString(renderData_ + '\n');
          if ( tokens ) self.lastGoodTokens_ = tokens;
          else          tokens = self.lastGoodTokens_;
          if ( tokens ) tokens.forEach(t => t.call(this));
        }));
    }
  ],

  listeners: [
    {
      name: 'updateRender',
      isMerged: true,
      mergeDelay: 150,
      code: function() { this.renderData_ = this.data; }
    }
  ],
});


foam.CLASS({
  package: 'foam.u2.view',
  name: 'MarkdownEditorView',
  extends: 'foam.u2.View',

  documentation: 'Markdown editor with formatting toolbar',

  imports: [
    'document',
    'window'
  ],

  css: `
    << {
      display: flex;
      flex-direction: column;
    }
    <<ButtonToolbar {
      display: flex;
      gap: 8px;
      width: 100%;
      flex-wrap: wrap;
      margin-bottom: 8px;
    }
    <<ButtonToolbar > button + button {
      margin-left: 0 !important;
    }
    <<separator {
      background: $backgroundSecondary;
      width: 1px;
      height: 2em;
      align-self: center;
    }
    <<tool.foam-u2-ActionView {
      padding: 6px 10px;
      max-height: unset;
    }
    <<hintTool {
      position: relative;
      display: inline-flex;
    }
    <<hintPopup {
      position: fixed;
      inset: auto;
      margin: 0;
      visibility: hidden;
      z-index: 1000;
      gap: 6px;
      padding: 6px;
      background: $white;
      border: 1px solid $borderDefault;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    }
    <<hintPopup:popover-open {
      display: flex;
    }
    <<hintOption {
      width: 24px;
      height: 24px;
      border-radius: 4px;
      border: 1px solid $white;
      background: $white;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0;
    }
    <<hintOption:hover {
      background: $backgroundTertiary;
    }
    <<hintIcon <<hintIcon svg{
      color: $textTertiary;
      fill: currentColor;
      flex: 0 0 6px;
      height: 6px;
    }
  `,

  requires: [
    'foam.u2.dialog.StyledModal',
    'foam.u2.markdown.HintCategory'
  ],

  properties: [
    {
      class: 'String',
      name: 'data'
    },
    'editorElement_',
    'hintButtonElement_',
    {
      class: 'String',
      name: 'lastTextColor',
      value: '#000000'
    },
    {
      class: 'String',
      name: 'lastBgColor',
      value: '#ffff00'
    },
    {
      class: 'Boolean',
      name: 'toggleHintPopup'
    }
  ],

  methods: [
    function render() {
      this.SUPER();
      var self = this;

      this
        .addClass()
        .startContext({ data: this })
        .start()
          .addClass(this.myClass('ButtonToolbar'))
          .start(this.BOLD, { themeIcon: 'bold', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.ITALIC, { themeIcon: 'italic', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.UNDERLINE, { themeIcon: 'underline', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.STRIKETHROUGH, { themeIcon: 'strikethrough', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start().addClass(this.myClass('separator')).end()
          .start(this.TEXT_COLOR, { label: 'Color', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.BG_COLOR, { label: 'BG', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start().addClass(this.myClass('separator')).end()
          .start(this.HEADING1, { label: 'H1', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.HEADING2, { label: 'H2', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.HEADING3, { label: 'H3', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.HEADING4, { label: 'H4', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start().addClass(this.myClass('separator')).end()
          .start(this.LEFT_JUSTIFY, { themeIcon: 'leftAlign', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.CENTER_JUSTIFY, { themeIcon: 'centerAlign', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.RIGHT_JUSTIFY, { themeIcon: 'rightAlign', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start().addClass(this.myClass('separator')).end()
          .start(this.NUMBERED_LIST, { themeIcon: 'numberedList', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.BULLET_LIST, { themeIcon: 'bulletedList', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start().addClass(this.myClass('separator')).end()
          .start(this.TABLE, { label: 'Table', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start().addClass(this.myClass('separator')).end()
          .start(this.LINK, { themeIcon: 'link', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.IMAGE, { themeIcon: 'image', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.HORIZONTAL_RULE, { label: 'HR', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start().addClass(this.myClass('separator')).end()
          .start(this.BLOCK_QUOTE, { themeIcon: 'blockQuote', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.CODE_BLOCK, { label: 'Code', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.INLINE_CODE, { label: '`code`', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start().addClass(this.myClass('separator')).end()
          .start(this.INSERT_TOC, { label: 'TOC', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.INSERT_SEARCH, { label: 'Search', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.INSERT_SECTION, { label: 'Section', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start().addClass(this.myClass('separator')).end()
          .start(this.INSERT_GLOSSARY, { label: 'Glossary', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.INSERT_DEF, { label: 'Def', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.INSERT_TERM, { label: 'Term', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start().addClass(this.myClass('separator')).end()
          .start(this.INSERT_EXAMPLE, { label: 'Example', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.INSERT_PERMISSIONED, { label: 'Perm', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start(this.INSERT_INCLUDE, { label: 'Include', size: 'SMALL' }).addClass(this.myClass('tool')).end()
          .start('div', null, this.hintButtonElement_$) // Hint button
            .addClass(this.myClass('hintTool'))
            .start(this.INSERT_HINT, { label: 'Hint', size: 'SMALL' }).addClass(this.myClass('tool')).end()
            .add(this.toggleHintPopup$.map(function(show) {
              if ( ! show ) return null;
              var popup = self.E().
                addClass(self.myClass('hintPopup')).
                attrs({ popover: 'manual' }).
                forEach(self.HintCategory.VALUES, function(c) {
                  this.start('button')
                    .addClass(self.myClass('hintOption'))
                    .attrs({ title: c.label })
                    .start().addClass(self.myClass('hintIcon'))
                      .add(foam.u2.tag.Image.create({
                        glyph: c.glyphName,
                        embedSVG: true
                      }))
                    .end()
                    .on('mousedown', function(e) {
                      e.stopPropagation();
                      self.insertHintTag(c);
                      self.toggleHintPopup = false;
                    })
                  .end();
                });
              self.positionHintPopup(popup);
              return popup;
            }))
          .end()
        .end()
        .endContext()
        .start(foam.u2.tag.TextArea, {
          rows: 20,
          cols: 80,
          onKey: true,
          data$: this.data$,
          escapeTextArea: false,
          placeholder: 'Enter markdown text...'
        }, this.editorElement_$)
        .end();
    },

    function wrapSelection(prefix, suffix) {
      var textarea = this.editorElement_.el_();
      var start = textarea.selectionStart;
      var end = textarea.selectionEnd;
      var selectedText = this.data.substring(start, end);

      if ( !selectedText ) return;

      var newText = this.data.substring(0, start) +
                    prefix + selectedText + suffix +
                    this.data.substring(end);

      this.data = newText;

      setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(start + prefix.length, end + prefix.length);
      }, 0);
    },

    function wrapLines(prefix, suffix) {
      suffix = suffix || '';
      var textarea  = this.editorElement_.el_();
      var start     = textarea.selectionStart;
      var end       = textarea.selectionEnd;
      var lineStart = this.data.lastIndexOf('\n', start - 1) + 1;
      var lineEnd   = this.data.indexOf('\n', end);

      if ( lineEnd === -1 ) lineEnd = this.data.length;

      var lines        = this.data.substring(lineStart, lineEnd).split('\n');
      var wrappedLines = lines.map(line => prefix + line + suffix);

      this.data = this.data.substring(0, lineStart) +
                  wrappedLines.join('\n') +
                  this.data.substring(lineEnd);

      setTimeout(() => textarea.focus(), 0);
    },

    function wrapLinesNumbered() {
      var textarea  = this.editorElement_.el_();
      var start     = textarea.selectionStart;
      var end       = textarea.selectionEnd;
      var lineStart = this.data.lastIndexOf('\n', start - 1) + 1;
      var lineEnd   = this.data.indexOf('\n', end);

      if ( lineEnd === -1 ) lineEnd = this.data.length;

      var lines         = this.data.substring(lineStart, lineEnd).split('\n');
      var numberedLines = lines.map((line, i) => (i + 1) + '. ' + line);

      this.data = this.data.substring(0, lineStart) +
                  numberedLines.join('\n') +
                  this.data.substring(lineEnd);

      setTimeout(() => textarea.focus(), 0);
    },

    function insertAtCursor(text, selectionOffset, selectionLength) {
      var textarea = this.editorElement_.el_();
      var start    = textarea.selectionStart;
      var end      = textarea.selectionEnd;
      var newText  = this.data.substring(0, start) +
                    text +
                    this.data.substring(end);

      this.data = newText;

      setTimeout(() => {
        textarea.focus();
        if ( selectionOffset !== undefined ) {
          var selStart = start + selectionOffset;
          var selEnd = selStart + (selectionLength || 0);
          textarea.setSelectionRange(selStart, selEnd);
        } else {
          textarea.setSelectionRange(start + text.length, start + text.length);
        }
      }, 0);
    },

    function insertTemplate(template, defaultText, selectPlaceholder) {
      var textarea     = this.editorElement_.el_();
      var start        = textarea.selectionStart;
      var end          = textarea.selectionEnd;
      var selectedText = this.data.substring(start, end);
      var text         = template.replace('$TEXT', selectedText || defaultText);

      this.data = this.data.substring(0, start) + text + this.data.substring(end);

      if ( selectPlaceholder ) {
        setTimeout(() => {
          textarea.focus();
          var placeholderStart = start + text.indexOf(selectPlaceholder);
          textarea.setSelectionRange(placeholderStart, placeholderStart + selectPlaceholder.length);
        }, 0);
      } else {
        setTimeout(() => textarea.focus(), 0);
      }
    },

    function openTableDialog() {
      var self = this;
      var rows = 3;
      var cols = 3;

      var modal = this.StyledModal.create({
        title: 'Insert Table',
        maxWidth: '400px'
      });

      modal
        .start()
          .start('p').add('Enter table dimensions:').end()
          .start()
            .style({ display: 'flex', gap: '16px', 'margin-bottom': '16px' })
            .start()
              .add('Rows: ')
              .start('input')
                .attrs({ type: 'number', min: 1, max: 20, value: rows })
                .on('input', function(e) { rows = parseInt(e.target.value) || 3; })
              .end()
            .end()
            .start()
              .add('Columns: ')
              .start('input')
                .attrs({ type: 'number', min: 1, max: 10, value: cols })
                .on('input', function(e) { cols = parseInt(e.target.value) || 3; })
              .end()
            .end()
          .end()
          .start()
            .style({ display: 'flex', 'justify-content': 'flex-end', gap: '8px' })
            .start('button')
              .add('Cancel')
              .on('click', function() { modal.closeModal(); })
            .end()
            .start('button')
              .add('Insert')
              .on('click', function() {
                self.insertTable(rows, cols);
                modal.closeModal();
              })
            .end()
          .end()
        .end();

      modal.open();
    },

    function insertTable(rows, cols) {
      var table = '';

      // Header row
      table += '|';
      for ( var c = 0; c < cols; c++ ) {
        table += ' Col' + (c + 1) + ' |';
      }
      table += '\n';

      // Separator row
      table += '|';
      for ( var c = 0; c < cols; c++ ) {
        table += '------|';
      }
      table += '\n';

      // Data rows
      for ( var r = 0; r < rows; r++ ) {
        table += '|';
        for ( var c = 0; c < cols; c++ ) {
          table += '      |';
        }
        table += '\n';
      }

      this.insertAtCursor('\n' + table + '\n');
    },

    function insertHintTag(category) {
      this.insertTemplate(
        '<hint category="' + category.name.toLowerCase() + '">\n$TEXT\n</hint>\n',
        'Hint text here...',
        'Hint text here...');
    },

    function positionHintPopup(popup) {
      var self = this;

      // Deferred so the popup is in the DOM and has dimensions.
      setTimeout(function() {
        var btn = self.hintButtonElement_ && self.hintButtonElement_.el_();
        var el  = popup.el_();
        if ( ! btn || ! el ) return;

        if ( el.showPopover ) {
          el.showPopover();
        } else {
          el.style.display = 'flex'; // No top layer; may clip in old browsers.
        }

        var b = btn.getBoundingClientRect();
        var p = el.getBoundingClientRect();
        var m = 8; // Min gap from the viewport edge.

        var left = b.left + b.width / 2 - p.width / 2;
        left = Math.max(m, Math.min(left, self.window.innerWidth - p.width - m));

        var top = b.top - p.height;
        if ( top < m ) top = b.bottom; // No room above, flip below.

        el.style.left       = left + 'px';
        el.style.top        = top + 'px';
        el.style.visibility = 'visible';
      }, 0);
    }
  ],

  actions: [
    {
      name: 'bold',
      label: 'B',
      toolTip: 'Bold',
      buttonStyle: 'TERTIARY',
      keyboardShortcuts: [ 'ctrl-b' ],
      code: function() {
        this.wrapSelection('**', '**');
      }
    },
    {
      name: 'italic',
      label: 'I',
      toolTip: 'Italic',
      buttonStyle: 'TERTIARY',
      keyboardShortcuts: [ 'ctrl-i' ],
      code: function() {
        this.wrapSelection('*', '*');
      }
    },
    {
      name: 'underline',
      label: 'U',
      toolTip: 'Underline',
      buttonStyle: 'TERTIARY',
      keyboardShortcuts: [ 'ctrl-u' ],
      code: function() {
        this.wrapSelection('<u>', '</u>');
      }
    },
    {
      name: 'strikethrough',
      label: 'S',
      toolTip: 'Strikethrough',
      buttonStyle: 'TERTIARY',
      keyboardShortcuts: [ 'ctrl-shift-x' ],
      code: function() {
        this.wrapSelection('~~', '~~');
      }
    },
    {
      name: 'textColor',
      label: 'Color',
      toolTip: 'Text Color',
      buttonStyle: 'TERTIARY',
      code: function() {
        var color = prompt('Enter text color (hex or name):', this.lastTextColor);
        if ( color ) {
          this.lastTextColor = color;
          this.wrapSelection('<span style="color: ' + color + ';">', '</span>');
        }
      }
    },
    {
      name: 'bgColor',
      label: 'BG',
      toolTip: 'Background Color',
      buttonStyle: 'TERTIARY',
      code: function() {
        var color = prompt('Enter background color (hex or name):', this.lastBgColor);
        if ( color ) {
          this.lastBgColor = color;
          this.wrapSelection('<span style="background-color: ' + color + ';">', '</span>');
        }
      }
    },
    {
      name: 'heading1',
      label: 'H1',
      toolTip: 'Heading 1',
      buttonStyle: 'TERTIARY',
      code: function() {
        this.wrapLines('# ');
      }
    },
    {
      name: 'heading2',
      label: 'H2',
      toolTip: 'Heading 2',
      buttonStyle: 'TERTIARY',
      code: function() {
        this.wrapLines('## ');
      }
    },
    {
      name: 'heading3',
      label: 'H3',
      toolTip: 'Heading 3',
      buttonStyle: 'TERTIARY',
      code: function() {
        this.wrapLines('### ');
      }
    },
    {
      name: 'heading4',
      label: 'H4',
      toolTip: 'Heading 4',
      buttonStyle: 'TERTIARY',
      code: function() {
        this.wrapLines('#### ');
      }
    },
    {
      name: 'leftJustify',
      label: '',
      buttonStyle: 'TERTIARY',
      toolTip: 'Align Left',
      code: function() {
        this.wrapLines('<div style="text-align: left;">', '</div>');
      }
    },
    {
      name: 'centerJustify',
      label: '',
      buttonStyle: 'TERTIARY',
      toolTip: 'Align Center',
      code: function() {
        this.wrapLines('<div style="text-align: center;">', '</div>');
      }
    },
    {
      name: 'rightJustify',
      label: '',
      buttonStyle: 'TERTIARY',
      toolTip: 'Align Right',
      code: function() {
        this.wrapLines('<div style="text-align: right;">', '</div>');
      }
    },
    {
      name: 'numberedList',
      label: '',
      buttonStyle: 'TERTIARY',
      toolTip: 'Numbered List',
      code: function() {
        this.wrapLinesNumbered();
      }
    },
    {
      name: 'bulletList',
      label: '',
      buttonStyle: 'TERTIARY',
      toolTip: 'Bulleted List',
      code: function() {
        this.wrapLines('- ');
      }
    },
    {
      name: 'link',
      label: 'Link',
      buttonStyle: 'TERTIARY',
      toolTip: 'Insert Link',
      keyboardShortcuts: [ 'ctrl-k' ],
      code: function() {
        this.insertTemplate('[$TEXT](url)', 'link text', 'url');
      }
    },
    {
      name: 'image',
      label: 'Image',
      buttonStyle: 'TERTIARY',
      toolTip: 'Insert Image',
      keyboardShortcuts: [ 'ctrl-shift-i' ],
      code: function() {
        this.insertTemplate('![$TEXT](image-url)', 'alt text', 'image-url');
      }
    },
    {
      name: 'horizontalRule',
      label: 'HR',
      buttonStyle: 'TERTIARY',
      toolTip: 'Horizontal Rule',
      code: function() {
        this.insertAtCursor('\n---\n');
      }
    },
    {
      name: 'blockQuote',
      label: '',
      buttonStyle: 'TERTIARY',
      toolTip: 'Quote',
      code: function() {
        this.wrapLines('> ');
      }
    },
    {
      name: 'codeBlock',
      label: 'Code',
      buttonStyle: 'TERTIARY',
      toolTip: 'Code Block',
      keyboardShortcuts: [ 'ctrl-shift-c' ],
      code: function() {
        this.insertTemplate('```\n$TEXT\n```\n', 'code here', 'code here');
      }
    },
    {
      name: 'inlineCode',
      label: '`code`',
      buttonStyle: 'TERTIARY',
      toolTip: 'Inline Code',
      keyboardShortcuts: [ 'ctrl-e' ],
      code: function() {
        this.wrapSelection('`', '`');
      }
    },
    {
      name: 'table',
      label: 'Table',
      buttonStyle: 'TERTIARY',
      toolTip: 'Insert Table',
      keyboardShortcuts: [ 'ctrl-shift-t' ],
      code: function() {
        this.openTableDialog();
      }
    },
    {
      name: 'insertTOC',
      label: 'TOC',
      buttonStyle: 'TERTIARY',
      toolTip: 'Insert Table of Contents',
      code: function() {
        this.insertAtCursor('<toc></toc>\n');
      }
    },
    {
      name: 'insertSearch',
      label: 'Search',
      buttonStyle: 'TERTIARY',
      toolTip: 'Insert Search Box',
      code: function() {
        this.insertAtCursor('<search></search>\n<searchcount></searchcount>\n');
      }
    },
    {
      name: 'insertSection',
      label: 'Section',
      buttonStyle: 'TERTIARY',
      toolTip: 'Insert Searchable Section',
      code: function() {
        this.insertTemplate('<section1 title="$TEXT">\nContent here...\n</section1>\n', 'Section Title', 'Section Title');
      }
    },
    {
      name: 'insertGlossary',
      label: 'Glossary',
      buttonStyle: 'TERTIARY',
      toolTip: 'Insert Glossary',
      code: function() {
        this.insertAtCursor('<glossary></glossary>\n');
      }
    },
    {
      name: 'insertDef',
      label: 'Def',
      buttonStyle: 'TERTIARY',
      toolTip: 'Define Glossary Term',
      code: function() {
        this.insertTemplate('<def term="$TEXT" definition="Definition here"></def>\n', 'term', 'term');
      }
    },
    {
      name: 'insertTerm',
      label: 'Term',
      buttonStyle: 'TERTIARY',
      toolTip: 'Reference Glossary Term',
      code: function() {
        this.insertTemplate('<term term="$TEXT"></term>', 'term', 'term');
      }
    },
    {
      name: 'insertExample',
      label: 'Example',
      buttonStyle: 'TERTIARY',
      toolTip: 'Insert Live Code Example',
      code: function() {
        this.insertTemplate('<example>\n$TEXT\n</example>\n', 'log("Hello, World!");', 'log("Hello, World!");');
      }
    },
    {
      name: 'insertPermissioned',
      label: 'Perm',
      buttonStyle: 'TERTIARY',
      toolTip: 'Insert Permissioned Content',
      code: function() {
        this.insertTemplate('<permissioned permission="$TEXT">\nContent here...\n</permissioned>\n', 'permission.name', 'permission.name');
      }
    },
    {
      name: 'insertInclude',
      label: 'Include',
      buttonStyle: 'TERTIARY',
      toolTip: 'Include Another Document',
      code: function() {
        this.insertTemplate('<include src="$TEXT"></include>\n', 'filename.md', 'filename.md');
      }
    },
    {
      name: 'insertHint',
      label: 'Hint',
      buttonStyle: 'TERTIARY',
      toolTip: 'Insert Hint',
      code: function() {
        var self = this;
        this.toggleHintPopup = ! this.toggleHintPopup;
        if ( this.toggleHintPopup ) {
          // Defer so this same click doesn't immediately close it.
          setTimeout(function() {
            self.document.addEventListener('click', self.onDocumentClick);
            self.onDetach(function() {
              self.document.removeEventListener('click', self.onDocumentClick);
            });
          }, 0);
        }
      }
    }
  ],

  listeners: [
    function onDocumentClick() {
      this.toggleHintPopup = false;
      this.document.removeEventListener('click', this.onDocumentClick);
    }
  ]
});
