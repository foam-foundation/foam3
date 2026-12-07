/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.dao.test',
  name: 'CachingDAOPollTest',
  extends: 'foam.core.test.JSTest',

  documentation: `A polling CachingDAO keeps polling after a poll it skipped
    because the tab was hidden, and after a poll whose request failed, so rows
    added to the source later still reach the cache.`,

  requires: [
    'foam.dao.ArrayDAO',
    'foam.dao.CachingDAO'
  ],

  classes: [
    {
      name: 'Rec',
      properties: [
        { class: 'Long', name: 'id' }
      ]
    },
    {
      name: 'FailingDAO',
      extends: 'foam.dao.ProxyDAO',
      properties: [
        { class: 'Boolean', name: 'failNext' }
      ],
      methods: [
        function select_(x, sink, skip, limit, order, predicate) {
          if ( this.failNext ) {
            this.failNext = false;
            return Promise.reject(new Error('request failed'));
          }
          return this.delegate.select_(x, sink, skip, limit, order, predicate);
        }
      ]
    }
  ],

  methods: [
    async function runTest(x) {
      await this.checkHidden(x);
      await this.checkFailedRequest(x);
    },

    function sleep(ms) {
      return new Promise(resolve => setTimeout(resolve, ms));
    },

    // Rows pushed straight into the array raise no put event, so only a poll can bring them in.
    function add(array, id) {
      array.array.push(this.Rec.create({ id: id }));
    },

    async function ids(dao) {
      return ( await dao.select() ).array.map(r => r.id).join(',');
    },

    function createCache(x, src) {
      return this.CachingDAO.create({
        src:                src,
        cache:              this.ArrayDAO.create({ of: this.Rec }, x),
        pollingInterval:    20,
        maxPollingInterval: 1000,
        pollingProperty:    this.Rec.ID
      }, x);
    },

    async function checkHidden(x) {
      var doc   = { hidden: true };
      var array = this.ArrayDAO.create({ of: this.Rec }, x);
      this.add(array, 1);
      var dao = this.createCache(x.createSubContext({ document: doc, loginSuccess: true }), array);
      await this.ids(dao);

      await this.sleep(100);
      x.test(dao.nextPollingInterval === 20, 'hidden: skipped polls leave the interval at 20, got ' + dao.nextPollingInterval);

      doc.hidden = false;
      this.add(array, 2);
      await this.sleep(150);
      var got = await this.ids(dao);
      x.test(got === '1,2', 'hidden: a row added after the tab shows again reaches the cache, ids: ' + got);

      dao.pollingInterval = 0;
    },

    async function checkFailedRequest(x) {
      var array = this.ArrayDAO.create({ of: this.Rec }, x);
      var src   = this.FailingDAO.create({ delegate: array }, x);
      this.add(array, 1);
      var dao = this.createCache(x.createSubContext({ document: { hidden: false }, loginSuccess: true }), src);
      await this.ids(dao);

      src.failNext = true;
      this.add(array, 2);
      await this.sleep(150);
      var got = await this.ids(dao);
      x.test(! src.failNext, 'failed request: a poll ran and failed');
      x.test(got === '1,2', 'failed request: the next poll brings the row in, ids: ' + got);

      dao.pollingInterval = 0;
    }
  ]
});
