/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao.test',
  name: 'CachingDAORemoveAllTest',
  extends: 'foam.core.test.JSTest',

  documentation: `Awaiting removeAll() on a caching DAO waits until its source
    has finished, so a put made right after it cannot reach the source first
    and be removed.`,

  requires: [
    'foam.dao.ArrayDAO',
    'foam.dao.QueryCachingDAO',
    'foam.dao.TTLSelectCachingDAO'
  ],

  classes: [
    {
      name: 'Rec',
      properties: [
        { class: 'Long', name: 'id' }
      ]
    },
    {
      // Finishes removeAll later, as a remote server does.
      name: 'SlowRemoveAllDAO',
      extends: 'foam.dao.ProxyDAO',
      properties: [
        { class: 'Boolean', name: 'removed' }
      ],
      methods: [
        async function removeAll_(x, skip, limit, order, predicate) {
          // A macrotask runs after every promise the caller chains in the meantime.
          await new Promise(resolve => setTimeout(resolve, 0));
          await this.delegate.removeAll_(x, skip, limit, order, predicate);
          this.removed = true;
        }
      ]
    }
  ],

  methods: [
    async function runTest(x) {
      await this.check(x, this.TTLSelectCachingDAO);
      await this.check(x, this.QueryCachingDAO);
    },

    async function check(x, cls) {
      var R      = this.Rec;
      var source = this.SlowRemoveAllDAO.create({ delegate: this.ArrayDAO.create({ of: R }, x) }, x);
      var dao    = cls.create({ delegate: source }, x);
      await dao.put(R.create({ id: 1 }, x));

      await dao.removeAll();
      x.test(source.removed, cls.name + ': awaiting removeAll waits for the source to finish');

      await dao.put(R.create({ id: 2 }, x));
      // Let a removeAll that is still running land before reading.
      await new Promise(resolve => setTimeout(resolve, 0));
      var ids = ( await source.select() ).array.map(r => r.id).join(',');
      x.test(ids === '2', cls.name + ': the put after removeAll is kept, ids left: ' + ( ids || 'none' ));
    }
  ]
});
