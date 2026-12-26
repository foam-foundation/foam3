/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.graph.test',
  name: 'GraphTraverserJSTest',
  extends: 'foam.core.test.JSTest',

  requires: [
    'foam.core.crunch.Capability',
    'foam.graph.Graph',
    'foam.graph.GraphNode',
    'foam.graph.GraphTraverser',
    'foam.graph.TraversalOrder',
    'foam.u2.crunch.wizardflow.GraphWizardletsAgent',
    'foam.u2.wizard.wao.NullWAO'
  ],

  documentation: `
    A graph is written here as { parentId: [childId] }, with the root first.
    A published pair is written 'parent:current', and ':A' for the root A.
  `,

  constants: {
    TREE:         { A: ['B', 'C'], B: ['D'], C: [], D: [] },
    // D can be reached by two paths, and has a child of its own
    SHARED_CHILD: { A: ['B', 'C'], B: ['D'], C: ['D'], D: ['E'], E: [] },
    CIRCLE:       { A: ['B'], B: ['A'] },
    // D hangs off the circle A, B, C
    CIRCLE_EXIT:  { A: ['B'], B: ['C', 'D'], C: ['A'], D: [] },
    SELF_LINK:    { A: ['B'], B: ['B'] }
  },

  methods: [
    async function runTest(x) {
      await this.testOrder(x);
      await this.testDescendants(x);
      await this.testPairs(x);
      await this.testCircles(x);
      await this.testWizardlets(x);
    },

    async function testOrder(x) {
      const { PRE_ORDER, POST_ORDER } = this.TraversalOrder;
      const nodes = async order => {
        const { pairs } = await this.traverse(this.TREE, { order });
        return pairs.map(pair => pair.split(':')[1]).join(' ');
      };

      x.expect(await nodes(PRE_ORDER), 'A B D C',
        'PRE_ORDER visits a parent before its children');
      x.expect(await nodes(POST_ORDER), 'D B C A',
        'POST_ORDER visits a parent after its children');
    },

    async function testDescendants(x) {
      const descendants = async links => (await this.traverse(links)).descendants;

      x.expect(await descendants(this.TREE), 'A:B A:C A:D B:D',
        'tree: only a node below another is its descendant, a sibling is not');
      x.expect(await descendants(this.SHARED_CHILD),
        'A:B A:C A:D A:E B:D B:E C:D C:E D:E',
        'shared child: it and its child are descendants of every node above them');
      x.expect(await descendants(this.CIRCLE), 'A:A A:B B:A B:B',
        'circle: each node is a descendant of every node on it, itself included');
      x.expect(await descendants(this.CIRCLE_EXIT),
        'A:A A:B A:C A:D B:A B:B B:C B:D C:A C:B C:C C:D',
        'circle: what hangs off it is a descendant of every node on it');
      x.expect(await descendants(this.SELF_LINK), 'A:B B:B',
        'self link: the node is its own descendant');
    },

    async function testPairs(x) {
      const once  = await this.traverse(this.SHARED_CHILD);
      const twice = await this.traverse(this.SHARED_CHILD,
        { allowDuplicatePairs: true });

      x.expect(once.pairs.join(' '), ':A A:B B:D D:E A:C C:D',
        'shared child: each pair is published once');
      x.expect(twice.pairs.join(' '), ':A A:B B:D D:E A:C C:D D:E',
        'shared child, allowDuplicatePairs: a pair is published for each path to it');
    },

    async function testCircles(x) {
      const expected = {
        CIRCLE:      ':A A:B B:A',
        CIRCLE_EXIT: ':A A:B B:C B:D C:A',
        SELF_LINK:   ':A A:B B:B'
      };
      for ( const name in expected ) {
        for ( const order of this.TraversalOrder.VALUES ) {
          const once  = await this.traverse(this[name], { order });
          const twice = await this.traverse(this[name],
            { order, allowDuplicatePairs: true });
          const label = `${name}, ${order.name}`;

          x.expect(once.error, undefined, `${label}: the traversal ends`);
          x.expect(once.pairs.sort().join(' '), expected[name],
            `${label}: each pair is published once`);
          x.expect(twice.error, undefined,
            `${label}, allowDuplicatePairs: the traversal ends`);
          x.expect([...new Set(twice.pairs)].sort().join(' '), expected[name],
            `${label}, allowDuplicatePairs: the same pairs are published`);
        }
      }
    },

    async function testWizardlets(x) {
      const agent = this.GraphWizardletsAgent.create({}, x.createSubContext({
        capabilities: [],
        capabilityGraph: this.graphOf(this.SHARED_CHILD),
        getWAO: () => this.NullWAO.create()
      }));
      await agent.execute();

      x.expect(agent.wizardlets.map(w => w.id).join(' '), 'E D B C A',
        'a capability wizard has every wizardlet once, prerequisites first');
      x.expect(agent.wizardlets
        .map(w => w.prerequisiteWizardlets.map(p => p.id).join()).join(' '),
        ' E D D B,C', 'a wizardlet knows its direct prerequisites');
    },

    function graphOf(links) {
      const data = {};
      for ( const id in links ) {
        data[id] = this.GraphNode.create({
          data: this.Capability.create({ id }),
          forwardLinks: links[id].map(childId => ({ id: childId }))
        });
      }
      return this.Graph.create({ data, roots: [ Object.values(data)[0] ] });
    },

    async function traverse(links, args) {
      const pairs     = [];
      const traverser = this.GraphTraverser.create({
        graph: this.graphOf(links),
        ...args
      });
      traverser.sub('process', (_1, _2, { parent, current }) => {
        pairs.push(`${parent ? parent.id : ''}:${current.id}`);
      });

      let error;
      try {
        await traverser.traverse();
      } catch (e) {
        error = e.name;
      }

      return {
        pairs,
        error,
        descendants: Object.keys(traverser.nodeToDescendants).sort().join(' ')
      };
    }
  ]
});
