/**
 * @license
 * Copyright 2019 The FOAM Authors. All Rights Reserved.
 *     http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.ruler',
  name: 'RulerDAO',
  extends: 'foam.dao.ProxyDAO',

  documentation: `
    RulerDAO selects all the rules that can be applied to specific dao depending on type of operation(create/update/remove). Selected rules are applied
    in the order specified in rule.priority until all are executed or until one of the rules forces execution to stop.
    See RulerDAOTest for examples.
  `,

  javaImports: [
    'foam.lang.Detachable',
    'foam.lang.FObject',
    'foam.lang.ReadOnlyDAOContext',
    'foam.lang.X',
    'foam.dao.AbstractSink',
    'foam.dao.ArraySink',
    'foam.dao.DAO',
    'foam.mlang.order.Desc',
    'foam.mlang.predicate.Predicate',
    'foam.mlang.sink.GroupBy',
    'foam.core.dao.Operation',
    'foam.core.logger.Logger',
    'java.util.ArrayList',
    'java.util.concurrent.locks.ReentrantLock',
    'java.util.List',
    'java.util.Map',
    'static foam.mlang.MLang.*'
  ],

  properties: [
    {
      class: 'String',
      name: 'daoKey',
      documentation: 'The dao name that rule needs to be applied on.'
    },
    {
      class: 'FObjectProperty',
      of: 'foam.mlang.predicate.Predicate',
      name: 'createBefore',
      javaFactory: `return AND(
  EQ(Rule.ASYNC, false),
  OR(
    EQ(Rule.OPERATION, Operation.CREATE),
    EQ(Rule.OPERATION, Operation.CREATE_OR_UPDATE)
  ),
  EQ(Rule.AFTER, false)
);`
    },
    {
      class: 'FObjectProperty',
      of: 'foam.mlang.predicate.Predicate',
      name: 'createAfter',
      javaFactory: `return AND(
  EQ(Rule.ASYNC, false),
  OR(
    EQ(Rule.OPERATION, Operation.CREATE),
    EQ(Rule.OPERATION, Operation.CREATE_OR_UPDATE)
  ),
  EQ(Rule.AFTER, true)
);`
    },
    {
      class: 'FObjectProperty',
      of: 'foam.mlang.predicate.Predicate',
      name: 'updateBefore',
      javaFactory: `return AND(
  EQ(Rule.ASYNC, false),
  OR(
    EQ(Rule.OPERATION, Operation.UPDATE),
    EQ(Rule.OPERATION, Operation.CREATE_OR_UPDATE)
  ),
  EQ(Rule.AFTER, false)
);`
    },
    {
      class: 'FObjectProperty',
      of: 'foam.mlang.predicate.Predicate',
      name: 'updateAfter',
      javaFactory: `return AND(
  EQ(Rule.ASYNC, false),
  OR(
    EQ(Rule.OPERATION, Operation.UPDATE),
    EQ(Rule.OPERATION, Operation.CREATE_OR_UPDATE)
  ),
  EQ(Rule.AFTER, true)
);`
    },
    {
      class: 'FObjectProperty',
      of: 'foam.mlang.predicate.Predicate',
      name: 'removeBefore',
      javaFactory: `return AND(
  EQ(Rule.ASYNC, false),
  EQ(Rule.OPERATION, Operation.REMOVE),
  EQ(Rule.AFTER, false)
);`
    },
    {
      class: 'FObjectProperty',
      of: 'foam.mlang.predicate.Predicate',
      name: 'removeAfter',
      javaFactory: `return AND(
  EQ(Rule.ASYNC, false),
  EQ(Rule.OPERATION, Operation.REMOVE),
  EQ(Rule.AFTER, true)
);`
    },
    {
      class: 'FObjectProperty',
      of: 'foam.mlang.predicate.Predicate',
      name: 'createAsync',
      javaFactory: `return AND(
  EQ(Rule.ASYNC, true),
  OR(
    EQ(Rule.OPERATION, Operation.CREATE),
    EQ(Rule.OPERATION, Operation.CREATE_OR_UPDATE)
  )
);`
    },
    {
      class: 'FObjectProperty',
      of: 'foam.mlang.predicate.Predicate',
      name: 'updateAsync',
      javaFactory: `return AND(
  EQ(Rule.ASYNC, true),
  OR(
    EQ(Rule.OPERATION, Operation.UPDATE),
    EQ(Rule.OPERATION, Operation.CREATE_OR_UPDATE)
  )
);`
    },
    {
      class: 'FObjectProperty',
      of: 'foam.mlang.predicate.Predicate',
      name: 'removeAsync',
      javaFactory: `return AND(
  EQ(Rule.ASYNC, true),
  EQ(Rule.OPERATION, Operation.REMOVE)
);`
    },
    {
      class: 'Map',
      name: 'rulesList',
      javaType: 'Map<Predicate, GroupBy>',
      javaFactory: `return new java.util.HashMap<Predicate, GroupBy>();`
    },
    {
      class: 'Map',
      name: 'ruleGroups',
      javaType: 'Map<Predicate, List<RuleGroup>>',
      javaFactory: 'return new java.util.HashMap<Predicate, List<RuleGroup>>();'
    }
  ],

  methods: [
    {
      name: 'put_',
      javaCode: `// The read below decides create or update and is the oldObj every rule sees. A rule
// that sets requiresLock needs that read to still be true at the write, so the lock
// covers both: two puts of one new id cannot both see no object and both create.
// After and async rules run outside the lock.
ReentrantLock lock = requiresLock_ ? lock_ : null;
if ( lock != null ) lock.lock();
FObject oldObj;
FObject ret;
try {
  oldObj = getDelegate().find_(x, obj);
  if ( oldObj == null ) {
    applyRules(x, obj, oldObj, getCreateBefore());
  } else {
    applyRules(x, obj, oldObj, getUpdateBefore());
  }

  // Clone and pass unfrozen object to 'sync' 'after' rules so, similar
  // to 'before' rules, the rule is not responsible for put'ing
  // and the updated object is properly passed on to the next rule.
  // If the object was modified in an 'after' rule, then it is 'put'.

  ret = getDelegate().put_(x, obj);
} finally {
  if ( lock != null ) lock.unlock();
}

if ( ret != null ) {
  ret = ret.fclone();

  // The second clone and the deep compare below only pay off if an 'after'
  // rule can run and change something. Most DAOs have none, and then the
  // snapshot is compared against an object nothing has touched.
  Predicate after = oldObj == null ? getCreateAfter() : getUpdateAfter();
  if ( hasRules(after) ) {
    FObject before = ret.fclone();
    applyRules(x, ret, oldObj, after);

    // Test for changes during 'after' rule
    if ( ! before.equals(ret) ) {
      ret = getDelegate().put_(x, ret);
    }
  }
}

// Apply async rules
if ( oldObj == null ) {
  applyRules(x, ret, oldObj, getCreateAsync());
} else {
  applyRules(x, ret, oldObj, getUpdateAsync());
}

return ret;`
    },
    {
      name: 'remove_',
      javaCode: `// A remove takes the same lock, so it cannot land between a locked put's read and write.
ReentrantLock lock = requiresLock_ ? lock_ : null;
if ( lock != null ) lock.lock();
FObject oldObj;
FObject ret;
try {
  oldObj = getDelegate().find_(x, obj);
  applyRules(x, obj, oldObj, getRemoveBefore());
  ret = getDelegate().remove_(x, obj);
} finally {
  if ( lock != null ) lock.unlock();
}
applyRules(x, ret, oldObj, getRemoveAfter());
applyRules(x, ret, oldObj, getRemoveAsync());
return ret;`
    },
    {
      name: 'hasRules',
      type: 'boolean',
      args: 'Predicate pred',
      documentation: `Whether applyRules has anything to run for pred.

        Reads the same cached list applyRules iterates. A group key only exists
        once a rule lands in it, so an empty list means no rule can run, and a
        caller can skip setup that only an executing rule justifies.`,
      javaCode: `List<RuleGroup> groups = getRuleGroups().get(pred);
return groups != null && ! groups.isEmpty();`
    },
    {
      name: 'updateRequiresLock',
      documentation: `Sets requiresLock_ to whether any enabled rule of this DAO sets requiresLock.
        Called whenever the cached rule lists change, so a write reads one field.`,
      javaCode: `for ( GroupBy groups : getRulesList().values() ) {
  for ( Object key : groups.getGroupKeys() ) {
    for ( Object rule : ((ArraySink) groups.getGroups().get(key)).getArray() ) {
      if ( ((Rule) rule).getRequiresLock() ) {
        requiresLock_ = true;
        return;
      }
    }
  }
}
requiresLock_ = false;`
    },
    {
      name: 'applyRules',
      args: 'Context x, foam.lang.FObject obj, foam.lang.FObject oldObj, Predicate pred',
      javaCode: `var logger = (Logger) x.get("logger");
var ruleGroups = getRuleGroups().get(pred);
var sink       = getRulesList().get(pred);
for ( var rg : ruleGroups ) {
  if ( rg.ruleF(x, oldObj, obj) ) {
    var rules = ((ArraySink) sink.getGroups().get(rg.getId())).getArray();
    if ( ! rules.isEmpty() ) {
      new RuleEngine(x, getX(), getDelegate()).execute(rules, obj, oldObj);
    }
  }
}
`
    },
    {
      name: 'updateRules',
      args: 'Context x',
      javaCode: `DAO localRuleDAO = getDaoKey().equals("localRuleDAO") ? this : (DAO) x.get("localRuleDAO");
localRuleDAO = localRuleDAO.where(EQ(Rule.DAO_KEY, getDaoKey()));

localRuleDAO.listen(
  new UpdateRulesListSink.Builder(getX())
    .setDao(this)
    .build()
  , null
);

localRuleDAO = localRuleDAO.where(EQ(Rule.ENABLED, true)).orderBy(new Desc(Rule.PRIORITY));
// Set rule context to readonly dao context
localRuleDAO.select(new AbstractSink(new ReadOnlyDAOContext(getX())));

addRuleList(localRuleDAO, getCreateBefore());
addRuleList(localRuleDAO, getUpdateBefore());
addRuleList(localRuleDAO, getRemoveBefore());
addRuleList(localRuleDAO, getCreateAfter());
addRuleList(localRuleDAO, getUpdateAfter());
addRuleList(localRuleDAO, getRemoveAfter());
addRuleList(localRuleDAO, getCreateAsync());
addRuleList(localRuleDAO, getUpdateAsync());
addRuleList(localRuleDAO, getRemoveAsync());

// RuleGroup listener
var ruleGroupDAO = (DAO) x.get("ruleGroupDAO");
ruleGroupDAO.listen(new AbstractSink() {
  @Override
  public void put(Object obj, Detachable sub) {
    updateRuleGroups(getCreateBefore());
    updateRuleGroups(getUpdateBefore());
    updateRuleGroups(getRemoveBefore());
    updateRuleGroups(getCreateAfter());
    updateRuleGroups(getUpdateAfter());
    updateRuleGroups(getRemoveAfter());
    updateRuleGroups(getCreateAsync());
    updateRuleGroups(getUpdateAsync());
    updateRuleGroups(getRemoveAsync());
  }
}, null);`
    },
    {
      name: 'cmd_',
      javaCode: `
  if ( ! ( obj instanceof RulerProbe ) )
    return getDelegate().cmd_(x, obj);

  RulerProbe probe = (RulerProbe) obj;
  switch ( probe.getOperation() ) {
    case UPDATE :
      probeRules(x, probe, probe.getAsync() ? getUpdateAsync()
        : probe.getAfter() ? getUpdateAfter() : getUpdateBefore());
      break;
    case CREATE :
      probeRules(x, probe, probe.getAsync() ? getCreateAsync()
        : probe.getAfter() ? getCreateAfter() : getCreateBefore());
      break;
    case REMOVE :
      probeRules(x, probe, probe.getAsync() ? getRemoveAsync()
        : probe.getAfter() ? getRemoveAfter() : getRemoveBefore());
      break;
    default :
      throw new RuntimeException("Unsupported operation type " + probe.getOperation() + " on dao.cmd(RulerProbe)");
    }
    return probe;`
    },
    {
      name: 'probeRules',
      args: [
        { name: 'x', type: 'X' },
        { name: 'probe', type: 'RulerProbe' },
        { name: 'predicate', type: 'foam.mlang.predicate.Predicate' }
      ],
      javaCode: `GroupBy groups;
Map rulesList = getRulesList();
FObject obj = (FObject) probe.getObject();
FObject oldObj = getDelegate().find_(x, obj);
groups = (GroupBy) rulesList.get(predicate);
for ( Object key : groups.getGroupKeys() ) {
  List<Rule> rules = ((ArraySink)(groups.getGroups().get(key))).getArray();
  new RuleEngine(x, getX(), this).probe(rules, probe, obj, oldObj);
}`
    },
    {
      name: 'addRuleList',
      args: [
        {
          name: 'dao',
          type: 'foam.dao.DAO'
        },
        {
          name: 'predicate',
          type: 'foam.mlang.predicate.Predicate'
        }
      ],
      javaCode: `
getRulesList().put(
  predicate,
  (GroupBy) dao.where(predicate)
               .select(GROUP_BY(Rule.RULE_GROUP, new ArraySink()))
);
updateRuleGroups(predicate);`
    },
    {
      name: 'updateRuleGroups',
      args: [ 'Predicate predicate' ],
      javaCode: `var dao = (DAO) getX().get("ruleGroupDAO");
var groupIds = new ArrayList(getRulesList().get(predicate).getGroupKeys());
var ruleGroups = new ArrayList<RuleGroup>();
dao.where(IN(RuleGroup.ID, groupIds)).select(new AbstractSink() {
  @Override
  public void put(Object obj, Detachable sub) {
    var rg = (RuleGroup) obj;
    ruleGroups.add(rg);
    groupIds.remove(rg.getId());
  }
});
getRuleGroups().put(predicate, ruleGroups);
updateRequiresLock();

// Log rule group not found error
var logger = (Logger) getX().get("logger");
for ( var groupId : groupIds ) {
  logger.error("RuleGroup not found. Rules in the group will not be run.", groupId);
}`
    }
  ],

  javaCode: `
    // Held from the read of the stored object to the write while requiresLock_ is true.
    // Built with the DAO, so two first writers cannot each build their own. Reentrant, so
    // a before rule that writes to the same DAO on the same thread does not wait on itself.
    protected final ReentrantLock lock_ = new ReentrantLock(true);

    // Whether any enabled rule of this DAO sets requiresLock; see updateRequiresLock().
    protected volatile boolean requiresLock_ = false;

    public RulerDAO(foam.lang.X x, foam.dao.DAO delegate, String serviceName) {
      setX(x);
      setDelegate(delegate);
      setDaoKey(serviceName);
      // This doesn't get called when using Builder,
      //   it must be called manually in this case.
      updateRules(x);
    }
  `
});
