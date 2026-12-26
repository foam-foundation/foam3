/**
 * @license
 * Copyright 2016 Google Inc. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao',
  name: 'ProxyListener',
  flags: ['js'],

  implements: ['foam.dao.Sink'],

  properties: [
    {
      name: 'predicate'
    },
    {
      class: 'Proxy',
      of: 'foam.dao.Sink',
      name: 'delegate'
    },
    {
      name: 'innerSub',
      type: 'foam.lang.Detachable'
    },
    {
      class: 'foam.dao.DAOProperty',
      name: 'dao'
    }
  ],

  methods: [
    {
      name: 'put',
      code: function put(obj, s) {
        this.delegate.put(obj, this);
      },
    },

    function outputJSON(outputter) {
      outputter.output(this.delegate);
    },

    {
      name: 'remove',
      code: function remove(obj, s) {
        this.delegate.remove(obj, this);
      },
    },

    {
      name: 'reset',
      code: function reset(s) {
        this.delegate.reset(this);
      },
    },

    function detach() {
      if ( this.innerSub ) this.innerSub.detach();
      this.SUPER();
    }
  ],

  listeners: [
    {
      name: 'update',
      code: function() {
        var old = this.innerSub;
        old && old.detach();
        this.innerSub = this.dao &&
          this.dao.delegate &&
          this.dao.delegate.listen_(this.__context__, this, this.predicate);
        this.reset();
      }
    }
  ]
});
