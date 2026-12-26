/**
 * @license
 * Copyright 2016 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  name: 'TabataSoundView',

  requires: [
    {
      path: 'foam.audio.Beep',
      flags: ['js']
    },
  ],

  properties: [
    {
      class: 'FObjectProperty',
      of: 'Tabata',
      required: true,
      name: 'data'
    },
    {
      name: 'shortBeep',
      factory: function() {
        return this.Beep.create({duration: 150, frequency: 330, type: 'sine'});
      }
    },
    {
      name: 'longBeep',
      factory: function() {
        return this.Beep.create({duration: 600, frequency: 600, type: 'sine'});
      }
    }
  ],

  methods: [
    {
      name: 'init',
      code: function() {
        this.SUPER();
        this.onDetach(this.data.remaining$.sub(this.onTick));
      }
    }
  ],

  listeners: [
    {
      name: 'onTick',
      code: function onTick() {
        if ( this.data.remaining === 0 ) {
          this.longBeep.play();
        } else if ( this.data.remaining < 4 ) {
          this.shortBeep.play();
        }
      }
    }
  ]
});
