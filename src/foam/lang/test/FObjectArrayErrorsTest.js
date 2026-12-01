/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.lang.test',
  name: 'FObjectArrayErrorsTest',
  extends: 'foam.core.test.JSTest',

  documentation: `
    An FObjectArray's <name>$errors slot is built once per object: every
    read returns the same slot, so reads add no listeners, and the slot
    still follows edits inside the elements and a replaced array.
  `,

  methods: [
    {
      name: 'runTest',
      code: function(x) {
        var P = 'foam.lang.test.arrayerrors';

        foam.CLASS({ package: P, name: 'Item', properties: [
          { class: 'String', name: 'v', required: true }
        ]});
        foam.CLASS({ package: P, name: 'Holder', properties: [
          { class: 'FObjectArray', of: P + '.Item', name: 'items', autoValidate: true }
        ]});

        var Item   = foam.lookup(P + '.Item');
        var Holder = foam.lookup(P + '.Holder');

        var item   = Item.create({}, x);
        var holder = Holder.create({ items: [ item ] }, x);

        var first = holder.slot('items$errors');
        x.test(first === holder.slot('items$errors') && first === holder.items$errors$,
          'every read of items$errors returns the same slot');

        var subs    = 0;
        var realSub = holder.sub;
        holder.sub  = function() { subs++; return realSub.apply(this, arguments); };
        for ( var i = 0 ; i < 10 ; i++ ) holder.slot('items$errors');
        delete holder.sub;
        x.test(subs === 0, 'ten more reads add no listener: ' + subs);

        x.test(holder.errors_ != null, 'an invalid element makes the holder invalid');
        item.v = 'ok';
        x.test(holder.errors_ == null, 'the holder turns valid when the element is fixed');
        holder.items = [ Item.create({}, x) ];
        x.test(holder.errors_ != null, 'a new array with an invalid element makes the holder invalid again');
        holder.items[0].v = 'ok';
        x.test(holder.errors_ == null, 'an edit inside the new array is followed');

        // A detached object has lost the listener that kept its slot current,
        // so a read after detach() builds a new slot that sees the new array.
        var detached = Holder.create({ items: [ Item.create({ v: 'ok' }, x) ] }, x);
        x.test(detached.items$errors$.get() == null, 'a valid array has no errors before detach');
        detached.detach();
        detached.items = [ Item.create({}, x) ];
        x.test(detached.items$errors$.get() != null, 'a read after detach() sees the invalid new array');
      }
    }
  ]
});
