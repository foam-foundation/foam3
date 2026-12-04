/**
 * @license
 * Copyright 2019 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2.view',
  name: 'JSONTextView',
  extends: 'foam.u2.View',
  requires: [
    'foam.json.Parser',
    'foam.u2.PropertyBorder',
    'foam.u2.tag.TextArea',
  ],
  messages: [
    { name: 'INVALID_JSON', message: 'Not valid JSON.' }
  ],
  properties: [
    {
      class: 'String',
      label: '',
      name: 'data_',
      view: function(_, x) {
        return x.data.TextArea.create({
          rows: x.data.rows,
          cols: x.data.cols,
        });
      },
      expression: function(data, dataVersion_) {
        return foam.json.Pretty.stringify(data);
      },
      postSet: function(_, n) {
        var value = this.parse_(n);
        if ( value === undefined ) {
          this.error = this.INVALID_JSON;
          return;
        }
        this.data = value;
        this.clearProperty('data_');
        this.error = '';
      },
      validateObj: function(error) {
        return error || null;
      }
    },
    {
      class: 'String',
      name: 'error'
    },
    {
      class: 'Int',
      name: 'dataVersion_',
      documentation: `Counts changes to the fields of data. Another view, such as a DetailView beside
        this one, edits the same object in place, so data itself never changes.`
    },
    'rows',
    'cols'
  ],
  methods: [
    function render() {
      var sub;
      var watch = () => {
        sub && sub.detach();
        sub = foam.lang.FObject.isInstance(this.data) ?
          this.data.sub('propertyChange', this.onDataPropertyChange) :
          null;
      };
      watch();
      this.onDetach(this.data$.sub(watch));
      this.onDetach(() => sub && sub.detach());
      this.startContext({ data: this }).tag(this.DATA_).endContext();
    },

    function parse_(text) {
      // The parser reads the unquoted keys Pretty.stringify writes, but only an object; a string,
      // number or array falls through to JSON.parse. Undefined means the text does not parse.
      var obj = this.Parser.create({ strict: false }).parseString(text, this.__context__);
      // A class that is not found, such as a misspelt one, parses to a plain object that keeps its class key.
      if ( obj !== null ) return foam.lang.FObject.isInstance(obj) || ! obj.class ? obj : undefined;
      try {
        var value = JSON.parse(text);
        return value !== null && typeof value === 'object' ?
          foam.json.parse(value, null, this.__context__) :
          value;
      } catch ( e ) {
        return undefined;
      }
    }
  ],
  listeners: [
    function onDataPropertyChange() {
      this.dataVersion_++;
    }
  ]
});
