/**
 * @license
 * Copyright 2016 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  name: 'Tabata',

  requires: [
    'foam.util.Timer',
    'TabataState'
  ],

  properties: [
    {
      class: 'Int',
      name: 'rounds',
      label: 'Number of rounds',
      value: 8
    },
    {
      class: 'Int',
      value: 5,
      name: 'setupTime'
    },
    {
      class: 'Int',
      name: 'workTime',
      value: 20,
      units: 'seconds'
    },
    {
      class: 'Int',
      name: 'restTime',
      value: 10,
      units: 'seconds'
    },
    {
      class: 'Int',
      name: 'currentRound',
      visibility: 'RO',
      value: 1
    },
    {
      class: 'Int',
      name: 'seconds',
      label: 'Total Time',
      visibility: 'RO',
      postSet: function() {
        this.elapsed = this.seconds - this.roundStart;
        this.remaining = this.roundLength - this.elapsed;
        if ( this.remaining == 0 ) this.state.next(this);
      }
    },
    {
      class: 'Int',
      name: 'elapsed',
      units: 'seconds',
      hidden: true
    },
    {
      class: 'Int',
      name: 'remaining',
      hidden: true,
      units: 'seconds',
      preSet: function(_, n) { return Math.max(0, n) }
    },
    {
      class: 'String',
      name: 'action',
      visibility: 'RO'
    },
    {
      class: 'Int',
      name: 'roundLength',
      hidden: true,
      units: 'seconds'
    },
    {
      class: 'Int',
      name: 'roundStart',
      hidden: true,
      units: 'seconds'
    },
    {
      class: 'FObjectProperty',
      of: 'foam.util.Timer',
      name: 'timer',
      required: true,
      hidden: true,
      factory: function() {
        var t = this.Timer.create();
        this.seconds$ = t.time$.map(function(t) { return Math.floor(t / 1000); });
        return t;
      },
    },
    {
      class: 'FObjectProperty',
      of: 'TabataState',
      name: 'state',
      required: true,
      factory: function() { return this.Warmup.create(); },
      hidden: true
    }
  ],

  methods: [
    {
      name: 'init',
      code: function() {},
    }
  ],

  classes: [
    {
      name: 'Warmup',
      implements: ['TabataState'],
      methods: [
        {
          name: 'start',
          code: function(t) {
            t.roundLength = t.setupTime;
            t.roundStart  = t.seconds;
            t.action      = 'Warmup';
          },
        },
        {
          name: 'next',
          code: function(t) {
            t.state = t.Work.create();
            t.state.start(t);
          },
        },
      ]
    },
    {
      name: 'Work',
      messages: [
        {
          name: 'action_string',
          message: 'WORK!',
        },
      ],
      implements: ['TabataState'],
      methods: [
        {
          name: 'start',
          code: function(t) {
            t.roundLength = t.workTime;
            t.roundStart = t.seconds;
            t.action = this.action_string;
          },
        },
        {
          name: 'next',
          code: function(t) {
            t.currentRound++;
            if ( t.currentRound >= t.rounds + 1 ) {
              t.state = t.Finish.create();
              t.currentRound = t.rounds;
            } else {
              t.state = t.Rest.create();
            }

            t.state.start(t);
          },
        },
      ]
    },
    {
      name: 'Rest',
      implements: ['TabataState'],
      messages: [
        {
          name: 'action_string',
          message: 'Rest',
        },
      ],
      methods: [
        {
          name: 'start',
          code: function(t) {
            t.roundLength = t.restTime;
            t.roundStart  = t.seconds;
            t.action      = this.action_string;
          },
        },
        {
          name: 'next',
          code: function(t) {
            t.state = t.Work.create();
            t.state.start(t);
          },
        },
      ]
    },
    {
      name: 'Finish',
      implements: ['TabataState'],
      messages: [
        {
          name: 'action_string',
          message: 'Finished',
        },
      ],
      methods: [
        {
          name: 'start',
          code: function(t) {
            t.action      = this.action_string;
            t.roundLength = 0;
            t.roundStart  = t.seconds;
            t.stop();
          },
        },
        {
          name: 'next',
          code: function(t) {},
        },
      ]
    }
  ],

  actions: [
    {
      name: 'start',
      code: function() {
        this.timer.start();
        this.state.start(this);
      }
    },
    {
      name: 'stop',
      code: function() { this.timer.stop(); },
    },
    {
      name: 'reset',
      code: function() {
        this.timer.stop();
        this.timer        = undefined;
        this.currentRound = undefined;
        this.state        = undefined;
        this.action       = undefined;
      }
    }
  ]
});
