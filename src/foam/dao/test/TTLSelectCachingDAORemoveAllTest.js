/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao.test',
  name: 'TTLSelectCachingDAORemoveAllTest',
  extends: 'foam.core.test.JSTest',

  documentation: `Awaiting removeAll() on a TTLSelectCachingDAO waits until its
    source has finished, so a put made right after it cannot reach the source
    first and be removed.`,

  requires: [
    'foam.dao.ArrayDAO',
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
      var R      = this.Rec;
      var source = this.SlowRemoveAllDAO.create({ delegate: this.ArrayDAO.create({ of: R }, x) }, x);
      var dao    = this.TTLSelectCachingDAO.create({ delegate: source }, x);
      await dao.put(R.create({ id: 1 }, x));

      await dao.removeAll();
      x.test(source.removed, 'Awaiting removeAll waits for the source to finish');

      await dao.put(R.create({ id: 2 }, x));
      var all = await dao.select();
      x.test(all.array.length === 1 && all.array[0].id === 2,
        'A put after removeAll is kept. Ids: ' + all.array.map(r => r.id).join(','));
    }
  ]
});
