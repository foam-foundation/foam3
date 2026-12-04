/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.lang.test',
  name: 'DeepSlotTest',
  extends: 'foam.core.test.JSTest',

  documentation: `
    Slot.deep() publishes when its value is replaced and when a property
    inside the value changes at any depth, subscribes to nothing while it has
    no listener, and lets a TitledArrayView row title follow a name typed
    into the row's object.
  `,

  methods: [
    {
      name: 'runTest',
      code: async function(x) {
        var P    = 'foam.lang.test.deepslot';
        var wait = ms => new Promise(r => setTimeout(r, ms));

        foam.CLASS({ package: P, name: 'Address', properties: [ 'city' ] });

        foam.CLASS({
          package: P,
          name: 'Person',
          properties: [
            { class: 'String', name: 'firstName' },
            { class: 'FObjectProperty', of: P + '.Address', name: 'address' }
          ],
          methods: [
            function toSummary() {
              return this.firstName + ( this.address?.city ? ' of ' + this.address.city : '' );
            }
          ]
        });

        foam.CLASS({ package: P, name: 'Holder', properties: [
          { class: 'FObjectProperty', of: P + '.Person', name: 'person' }
        ]});

        // toSummary() resolves after this.delay ms, so a first edit can
        // resolve after a second one.
        foam.CLASS({
          package: P,
          name: 'SlowPerson',
          properties: [ 'firstName', 'delay' ],
          methods: [
            function toSummary() {
              var name = this.firstName;
              return new Promise(r => setTimeout(() => r(name), this.delay));
            }
          ]
        });

        // An expression argument named <property>$deep reruns on edits inside the value.
        foam.CLASS({
          package: P,
          name: 'Team',
          properties: [
            { class: 'FObjectArray', of: P + '.Person', name: 'people' },
            { class: 'FObjectProperty', of: P + '.Person', name: 'lead' },
            { name: 'names', expression: function(people$deep) { return people$deep.map(p => p.firstName).join(','); } },
            { name: 'leadCity', expression: function(lead$deep) { return lead$deep?.address?.city; } }
          ]
        });

        var Address    = x.lookup(P + '.Address');
        var Person     = x.lookup(P + '.Person');
        var Holder     = x.lookup(P + '.Holder');
        var SlowPerson = x.lookup(P + '.SlowPerson');

        // True when any property of o has a propertyChange listener.
        function listening(o) {
          return o.cls_.getAxiomsByClass(foam.lang.Property).some(p => o.hasListeners('propertyChange', p.name));
        }

        var Team = x.lookup(P + '.Team');
        var team = Team.create({
          people: [ Person.create({ firstName: 'Ann' }), Person.create({ firstName: 'Bo' }) ],
          lead:   Person.create({ firstName: 'Cy', address: Address.create({ city: 'Lyon' }) })
        });
        x.test(team.names === 'Ann,Bo', 'people$deep first read: ' + team.names);
        team.people[1].firstName = 'Bea';
        x.test(team.names === 'Ann,Bea', 'people$deep reruns on an edit inside an element: ' + team.names);
        team.people = [ Person.create({ firstName: 'Di' }) ];
        x.test(team.names === 'Di', 'people$deep follows a new array: ' + team.names);
        x.test(team.leadCity === 'Lyon', 'lead$deep first read: ' + team.leadCity);
        team.lead.address.city = 'Rome';
        x.test(team.leadCity === 'Rome', 'lead$deep reruns on an edit two levels down: ' + team.leadCity);
        var twice      = Person.create({ firstName: 'Flo' });
        var twiceCalls = 0;
        var twiceSub   = foam.lang.SimpleSlot.create({ value: [ twice, twice ] }).deep().sub(() => twiceCalls++);
        twice.firstName = 'Gil';
        x.test(twiceCalls === 1, 'an element listed twice in an array is heard once: ' + twiceCalls);
        twiceSub.detach();
        x.test(! listening(twice), 'detaching the array deep slot releases the repeated element');

        // deep() subscribes only while it has a listener.
        var address = Address.create({ city: 'Lyon' });
        var person  = Person.create({ firstName: 'Ann', address: address });
        var holder  = Holder.create({ person: person });
        var deep    = holder.person$.deep();
        x.test(! [ holder, person, address ].some(listening), 'deep() subscribes to nothing before sub()');
        var calls = 0;
        var sub   = deep.sub(() => calls++);
        address.city = 'Paris';
        x.test(calls === 1, 'deep().sub() hears a nested edit');
        sub.detach();
        x.test(! [ holder, person, address ].some(listening), 'deep() subscribes to nothing after its last sub is detached');
        deep.sub(s => s.detach());
        address.city = 'Lyon';
        x.test(! [ holder, person, address ].some(listening), 'a listener detaching its own sub releases everything');
        var longCalls = 0;
        var longSub   = deep.sub('propertyChange', 'value', () => longCalls++);
        address.city = 'Paris';
        x.test(longCalls === 1, "sub('propertyChange', 'value', l) hears a nested edit");
        longSub.detach();
        x.test(! [ holder, person, address ].some(listening), 'the long-form sub releases everything when detached');
        var topicCalls = 0, plainCalls = 0;
        var topicSub   = deep.sub('propertyChange', () => topicCalls++);
        var plainSub   = deep.sub(() => plainCalls++);
        address.city = 'Lyon';
        x.test(topicCalls === 1 && plainCalls === 1, "sub('propertyChange', l) then sub(l) both hear a nested edit: " + topicCalls + ',' + plainCalls);
        topicSub.detach();
        topicSub.detach();
        x.test(listening(address), 'detaching one of two listeners, even twice, keeps the walk');
        plainSub.detach();
        x.test(! [ holder, person, address ].some(listening), 'detaching the last listener releases everything');
        address.city = 'Paris';
        var deepSub = person.deepSub(() => {});
        x.test(foam.lang.FObject.isInstance(deepSub), 'deepSub() returns an FObject');
        deepSub.detach();
        x.test(! [ person, address ].some(listening), 'detaching deepSub() releases everything');
        address.city = 'Lyon';

        // deep().map() follows edits at any depth and a swapped object.
        var summary = holder.person$.deep().map(p => p.toSummary());
        x.test(summary.get() === 'Ann of Lyon', 'first read: ' + summary.get());
        person.firstName = 'Bea';
        x.test(summary.get() === 'Bea of Lyon', 'follows an edit to firstName: ' + summary.get());
        address.city = 'Rome';
        x.test(summary.get() === 'Bea of Rome', 'follows an edit to address.city: ' + summary.get());
        var other = Person.create({ firstName: 'Cy' });
        holder.person = other;
        x.test(summary.get() === 'Cy', 'follows a swapped person: ' + summary.get());
        x.test(! listening(person) && ! listening(address), 'the old person and its address have no listeners');
        var published = 0;
        summary.sub(() => published++);
        person.firstName = 'Dee';
        x.test(published === 0, 'an edit to the old person does not publish');
        other.firstName = 'Eve';
        x.test(published === 1 && summary.get() === 'Eve', 'an edit to the new person publishes once');
        summary.detach();
        x.test(! listening(holder) && ! listening(other), 'detaching the mapped slot releases the deep slot');

        // An async toSummary(): the latest edit wins over a slower earlier one.
        var slow      = SlowPerson.create({ firstName: 'Fay', delay: 0 });
        var slowSlot  = foam.lang.SimpleSlot.create({ value: slow }).deep().map(p => p.toSummary());
        slowSlot.get();
        await wait(20);
        x.test(slowSlot.get() === 'Fay', 'an async summary resolves: ' + slowSlot.get());
        slow.delay = 60;
        slow.firstName = 'Gus';
        slowSlot.get();
        slow.delay = 10;
        slow.firstName = 'Hal';
        slowSlot.get();
        await wait(120);
        x.test(slowSlot.get() === 'Hal', 'a stale async summary is ignored: ' + slowSlot.get());
        slowSlot.detach();

        // A TitledArrayView row title follows a name typed into its object.
        // A plain View shows the row's object, so any listener left after
        // remove() comes from the row itself.
        var rowPerson = Person.create();
        var view      = x.lookup('foam.u2.view.TitledArrayView').create({ of: Person, data: [ rowPerson ], valueView: { class: 'foam.u2.View' } }, x);
        view.write(x.document.body);
        await wait(50);
        var title = () => view.el_().querySelector('[class*="item-name"]')?.textContent;
        x.test(title() === '', 'a new row starts with an empty title: ' + title());
        rowPerson.firstName = 'Ivy';
        await wait(50);
        x.test(title() === 'Ivy', 'the row title follows the typed name: ' + title());
        view.remove();
        x.test(! listening(rowPerson), 'a removed view leaves no listener on the row object');

        // A slot built with this.slot(fn, x$.deep()) is released when the
        // view detaches, with no onDetach in the caller.
        var owned     = Person.create({ firstName: 'Kai', address: Address.create({ city: 'Rome' }) });
        var ownerView = x.lookup('foam.u2.View').create({ data: owned }, x);
        var ownedSlot = ownerView.slot(p => p.toSummary(), ownerView.data$.deep());
        ownedSlot.sub(() => {});
        owned.address.city = 'Lima';
        x.test(ownedSlot.get() === 'Kai of Lima', 'a this.slot(fn, x$.deep()) slot follows an inner edit: ' + ownedSlot.get());
        x.test(listening(owned) && listening(owned.address), 'the slot listens to the object while the view lives');
        ownerView.detach();
        x.test(! listening(owned) && ! listening(owned.address), 'detaching the view releases a this.slot(fn, x$.deep()) slot');

        // An ArrayView republishes its array when a row's object changes;
        // with deep, also on edits further inside it. A plain View shows each
        // row, so any listener left after remove() comes from the row's own
        // subscription.
        async function republishes(deep, edit) {
          var element   = Person.create({ firstName: 'Jo', address: Address.create({ city: 'Oslo' }) });
          var arrayView = x.lookup('foam.u2.view.ArrayView').create({ deep: deep, data: [ element ], valueView: { class: 'foam.u2.View' } }, x);
          arrayView.write(x.document.body);
          await wait(50);
          var data = arrayView.data;
          edit(element);
          await wait(50);
          var result = arrayView.data !== data && arrayView.data[0] === element;
          arrayView.remove();
          x.test(! listening(element) && ! listening(element.address), 'a removed ArrayView leaves no listener on its elements, deep ' + deep);
          return result;
        }
        x.test(await republishes(false, e => e.firstName = 'Kim'), 'an edit to an ArrayView row object republishes the array');
        x.test(! await republishes(false, e => e.address.city = 'Bern'), 'an ArrayView without deep ignores an edit inside the row object');
        x.test(await republishes(true, e => e.address.city = 'Bern'), 'a deep ArrayView republishes on an edit inside the row object');

        // A row whose object is replaced follows the new one.
        var first     = Person.create({ firstName: 'Lu' });
        var second    = Person.create({ firstName: 'Mo' });
        var swapView  = x.lookup('foam.u2.view.ArrayView').create({ data: [ first ], valueView: { class: 'foam.u2.View' } }, x);
        swapView.write(x.document.body);
        await wait(50);
        swapView.dataViewMap[first.$UID].value = second;
        await wait(50);
        x.test(! listening(first) && listening(second), 'a replaced row object is released and its replacement watched');
        var swapData = swapView.data;
        second.firstName = 'Ned';
        await wait(50);
        x.test(swapView.data !== swapData && swapView.data[0] === second, 'an edit to the replacement object republishes the array');
        swapView.remove();
        x.test(! listening(second), 'a removed ArrayView leaves no listener on the replacement object');
      }
    }
  ]
});
