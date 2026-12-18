/**
 * @license
 * Copyright 2017 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.u2',
  name: 'EnumView',
  extends: 'foam.u2.view.ChoiceView',

  imports: [
    'auth?'
  ],

  static: [
    async function getPermittedValues(auth, of) {
      // Values of 'of' the user holds <enum>.read.<label> for.
      var prefix  = of.name.toLowerCase() + '.read.';
      var granted = await Promise.all(of.VALUES.map(v => auth.check(null, prefix + v.label.toLowerCase())));
      return of.VALUES.filter((v, i) => granted[i]);
    }
  ],

  properties: [
    {
      class: 'Class',
      name: 'of',
      required: true
    },
    {
       class: 'Boolean',
       name: 'permissioned',
       documentation: 'If enum has permissioned values'
    },
    {
      name: 'choices',
      expression: function(of) {
        return of ? of.VALUES.map(function(v) {
          return [v, v.label];
        }) : [];
      }
    }
  ],

  methods: [
    async function render() {
      // SUPER is only bound until the first await.
      var SUPER = this.SUPER;
      if ( this.permissioned && this.of && this.auth ) await this.loadPermittedChoices();
      SUPER.call(this);
    },

    function fromProperty(p) {
      this.SUPER(p);
      if ( ! this.of ) this.of = p.of;
    },

    async function loadPermittedChoices() {
      var of        = this.of;
      var permitted = await this.cls_.getPermittedValues(this.auth, of);
      // Keep the record's current value, so an unpermitted value is shown as it is rather than replaced by the first choice.
      var current = this.data;
      this.choices = of.VALUES
        .filter(v => permitted.includes(v) || v === current)
        .map(v => [v, v.label]);
    }
  ]
});
