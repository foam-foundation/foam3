/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.lang.test',
  name: 'DeepSubTest',
  extends: 'foam.core.test.JSTest',

  documentation: `
    FObject.deepSub() hears changes at any depth, and its detachable removes
    every subscription it made: on detach, when a child is replaced or
    cleared, and for every property named in opt_props. A child reachable by
    two paths stays watched until both are gone, and the walk builds a
    factory value so edits inside it are heard.
  `,

  methods: [
    {
      name: 'runTest',
      code: function(x) {
        var P = 'foam.lang.test.deepsub';

        foam.CLASS({ package: P, name: 'Address', properties: [ 'city' ] });

        foam.CLASS({ package: P, name: 'Person', properties: [
          'firstName',
          { class: 'FObjectProperty', of: P + '.Address', name: 'address' }
        ]});

        foam.CLASS({ package: P, name: 'Holder', properties: [
          { class: 'FObjectProperty', of: P + '.Person', name: 'person' },
          { class: 'FObjectArray',    of: P + '.Person', name: 'people' },
          { class: 'FObjectProperty', of: P + '.Person', name: 'lead' },
          'note',
          {
            class: 'FObjectProperty',
            of: P + '.Person',
            name: 'lazy',
            factory: function() { this.built = true; return x.lookup(P + '.Person').create(); }
          },
          { class: 'Boolean', name: 'built', transient: true }
        ]});

        var Address = x.lookup(P + '.Address');
        var Person  = x.lookup(P + '.Person');
        var Holder  = x.lookup(P + '.Holder');

        // True when any property of o has a propertyChange listener.
        function listening(o) {
          return o.cls_.getAxiomsByClass(foam.lang.Property).some(p => o.hasListeners('propertyChange', p.name));
        }

        function make() {
          var address = Address.create({ city: 'Lyon' });
          var person  = Person.create({ firstName: 'Ann', address: address });
          var other   = Person.create({ firstName: 'Bob' });
          var holder  = Holder.create({ person: person, people: [ other ] });
          return { address, person, other, holder };
        }

        // Changes at every depth reach the listener.
        var t = make();
        var calls = [];
        var sub = t.holder.deepSub((s, topic, name) => calls.push(name));
        t.address.city = 'Paris';
        t.other.firstName = 'Bea';
        x.test(calls.join() === 'city,firstName', 'deepSub hears a nested object and an array element: ' + calls.join());

        // Detach releases every object in the tree.
        sub.detach();
        x.test(! [ t.holder, t.person, t.address, t.other ].some(listening), 'after detach no object in the tree has listeners');
        calls = [];
        t.address.city = 'Rome';
        x.test(calls.length === 0, 'after detach a nested edit is not heard');

        // Replacing a child releases its whole subtree and watches the new one.
        t = make();
        calls = [];
        sub = t.holder.deepSub((s, topic, name) => calls.push(name));
        var newPerson = Person.create({ firstName: 'Cy', address: Address.create() });
        t.holder.person = newPerson;
        x.test(! listening(t.person) && ! listening(t.address), 'a replaced child and its own children have no listeners');
        calls = [];
        newPerson.address.city = 'Oslo';
        x.test(calls.join() === 'city', 'the replacing child is watched to any depth');

        // Clearing a child releases it too.
        t.holder.clearProperty('person');
        x.test(! listening(newPerson) && ! listening(newPerson.address), 'a cleared child has no listeners');
        sub.detach();

        // opt_props watches and releases every named property, not only the last.
        t = make();
        calls = [];
        sub = t.holder.deepSub((s, topic, name) => calls.push(name), [ Holder.PERSON, Holder.PEOPLE ]);
        t.address.city = 'Nice';
        t.other.firstName = 'Dee';
        t.holder.note = 'ignored';
        x.test(calls.join() === 'city,firstName', 'opt_props walks every named property and skips the others: ' + calls.join());
        sub.detach();
        x.test(! [ t.holder, t.person, t.address, t.other ].some(listening), 'opt_props: detach releases every named property');

        // A child reachable by two paths survives the removal of one path.
        t = make();
        t.holder.lead = t.person;
        calls = [];
        sub = t.holder.deepSub((s, topic, name) => calls.push(name));
        t.holder.lead = t.other;
        x.test(listening(t.person), 'a shared child is still watched while another path reaches it');
        t.person.firstName = 'Eve';
        x.test(calls.indexOf('firstName') != -1, 'an edit to the shared child is still heard');
        t.holder.person = null;
        x.test(! listening(t.person) && ! listening(t.address), 'a shared child is released once no path reaches it');
        sub.detach();

        // A cycle is released by detach although its counts never reach zero.
        t = make();
        var back = Holder.create({ person: t.person });
        t.address.city = back;
        sub = t.holder.deepSub(() => {});
        x.test(listening(back), 'a cycle back through the tree is watched');
        sub.detach();
        x.test(! [ t.holder, t.person, t.address, back ].some(listening), 'detach releases a cycle');

        // The walk builds a factory value, since building it publishes
        // nothing, and so does the first set of a property nobody has read.
        var h      = Holder.create();
        var hCalls = 0;
        sub = h.deepSub(() => hCalls++);
        x.test(h.built && listening(h.lazy), 'deepSub builds and watches a factory value');
        h.lazy.firstName = 'Ed';
        x.test(hCalls === 1, 'an edit inside a factory-built value is heard: ' + hCalls);
        sub.detach();
        var h2      = Holder.create();
        var h2Calls = 0;
        sub = h2.deepSub(() => h2Calls++);
        var newLazy = Person.create();
        h2.lazy = newLazy;
        newLazy.firstName = 'Flo';
        x.test(h2Calls === 2, 'setting a factory property after deepSub, then an edit inside it, are heard: ' + h2Calls);
        sub.detach();
        x.test(! [ h2, newLazy ].some(listening), 'detach releases the factory-built and the newly set value');

        // clearProperty() gives listeners the cleared value as the previous one.
        var p    = Person.create({ firstName: 'Fay' });
        var prev;
        p.firstName = 'Gus';
        p.firstName$.sub((s, topic, name, slot) => prev = slot.getPrev());
        p.clearProperty('firstName');
        x.test(prev === 'Gus', 'clearProperty sets the previous value before publishing: ' + prev);
      }
    }
  ]
});
