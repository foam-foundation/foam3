/**
 * @license
 * Copyright 2019 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

package foam.core.ruler;

import foam.lang.*;
import foam.dao.DAO;
import foam.core.auth.*;
import foam.core.dao.Operation;
import foam.core.logger.Logger;
import foam.core.pm.PM;
import java.lang.Exception;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.Semaphore;

public class RuleEngine extends ContextAwareSupport {
  protected DAO                      delegate_         = null;
  protected DAO                      ruleHistoryDAO_   = null;
  protected AtomicBoolean            stops_            = new AtomicBoolean(false);
  protected Map<String, Object>      results_          = new HashMap<>();
  protected Map<String, RuleHistory> savedRuleHistory_ = new HashMap<>();
  protected X                        userX_;
  protected CompoundContextAgency    asyncAgency_      = new CompoundContextAgency();
  protected Semaphore                lock_             = null;

  public RuleEngine(X x, X systemX, DAO delegate, Semaphore lock) {
    this(x, systemX, delegate);
    lock_ = lock;
  }

  public RuleEngine(X x, X systemX, DAO delegate) {
    setX(systemX);
    setDelegate(delegate);
    ruleHistoryDAO_ = (DAO) x.get("ruleHistoryDAO");
    userX_ = x;
  }

  public DAO getDelegate() {
    return delegate_;
  }

  public void setDelegate(DAO delegate) {
    this.delegate_ = delegate;
  }

  /**
   * Executes rules by applying their actions. Async rules will be submitted to
   * 'asyncExecutor_' which will execute all rule actions sequentially in a new
   * thread.
   *
   * Each rule would check object applicability before applying action.
   *
   * Before generating any logger.debug(...) calls rule.debug property should be tested:
   *  if ( rule.getDebug() ) { logger.debug(…) };
   *
   * @param rules - Rules to be considered applying
   * @param obj - FObject supplied to rules for execution
   * @param oldObj - Old FObject supplied to rules for execution
   */

  public boolean execute(List<Rule> rules, FObject obj, FObject oldObj) {
    CompoundContextAgency compoundAgency = new CompoundContextAgency();
    ContextualizingAgency agency         = new ContextualizingAgency(compoundAgency, userX_, getX());
    Logger                logger         = (Logger) getX().get("logger");
    boolean               locked         = false;

    for ( Rule rule : rules ) {
      PM pm = PM.create(getX(), RulerDAO.getOwnClassInfo(), rule.getDaoKey(), rule.getId());
      try {
        if ( stops_.get()                  ) break;
        if ( ! isRuleActive(rule)          ) continue;
        if ( ! checkPermission(rule, obj)  ) continue;
        if ( ! rule.ruleF(userX_, oldObj, obj) ) continue;

        // Only a before rule takes the lock: RulerDAO releases it after the write, and after
        // and async rules run once the write is done, so their lock would never be released.
        if ( ! locked && lock_ != null && rule.getRequiresLock() && ! rule.getAfter() && ! rule.getAsync() ) {
          locked = true;
          // Ignores interrupts: an interrupted acquire used to count as taken, and RulerDAO's
          // release then left the lock with a second permit.
          lock_.acquireUninterruptibly();
          // RulerDAO read oldObj before this lock, so another write may have landed since:
          // a resend can read RUNNING while the runner saves COMPLETED. Read it again, so
          // this rule and the ones after it decide on the object as it is stored now.
          oldObj = getDelegate().find_(userX_, obj);
          if ( ! rule.ruleF(userX_, oldObj, obj) ) continue;
        }

        applyRule(rule, obj, oldObj, agency);
      } catch (Exception e) {
        if ( locked ) lock_.release();
        // To be expected if a rule blocks an operation. Not an error.
        logger.debug(this.getClass().getSimpleName(), "id", rule.getId(), "\\nrule", rule, "\\nobj", obj, "\\nold", oldObj, "\\n", e);
        throw e;
      } finally {
        pm.log(x_);
      }
    }

    if ( asyncAgency_.getAgents().size() > 0 ) {
      // TODO: make a better description which includes objectID and ruleGroupID
      String desc = "Async rule group";
      ((Agency) getX().get("ruleThreadPool")).submit(userX_, asyncAgency_,  desc);
    }

    try {
      compoundAgency.execute(x_);
    } catch (Exception e) {
      // Allow network exceptions to pass through
      // TODO: use foam.lang.Exception when interface properties
      //       are supported in Java generation
      if ( e instanceof foam.lang.FOAMException ) {
        RuntimeException clientE = (RuntimeException) ((foam.lang.FOAMException) e).getClientRethrowException();
        if ( clientE != null ) throw clientE;
      }

      // This should never happen.
      // It means there's a bug in a Rule agent and it should be fixed.
      var message = "CRITICAL UNEXPECTED EXCEPTION EXECUTING RULE(S): \n";
      for ( Rule rule : rules ) {
        message += rule.getId();
        message += " ";
        message += rule.getName();
        message += "\n";
      }

      logger.error(message, e);
      throw new RuntimeException(message, e);
    }

    return locked;
 }

  /**
   * Probes rules execution by applying actions and skipping
   * execution of agents that contain code that effects the system
   *
   * @param rules - Rules to be considered applying
   * @param obj - FObject supplied to rules for execution
   * @param rulerProbe -
   * @param oldObj - Old FObject supplied to rules for execution
   */
  public void probe(List<Rule> rules, RulerProbe rulerProbe, FObject obj, FObject oldObj) {
    PM pm = PM.create(getX(), RulerProbe.getOwnClassInfo(), "Probe:" + obj.getClassInfo());

    try {
      for ( Rule rule : rules ) {
        if ( ! isRuleActive(rule)                   ) continue;
        if ( ! checkPermission(rule, obj)           ) continue;
        if ( ! rule.ruleF(userX_, oldObj, obj)      ) continue;

        TestedRule agent = new TestedRule();
        agent.setRule(rule.getId());
        if ( stops_.get() ) {
          agent.setMessage("Not executed because was overridden and forced to stop.");
          agent.setPassed(false);
          rulerProbe.getAppliedRules().add(agent);
          continue;
        }

        if ( rule.getAsync() ) {
          agent.setMessage("Async rule, action not executed.");
          rulerProbe.getAppliedRules().add(agent);
          continue;
        }

        try {
          applyRule(rule, obj, oldObj, agent);
          agent.setMessage("Successfully applied");
        } catch (Exception e ) {
          agent.setPassed(false);
          agent.setMessage(e.getMessage());
        }

        rulerProbe.getAppliedRules().add(agent);
      }
    } finally {
      pm.log(x_);
    }
  }

  /**
   * Stops the execution of rules.
   */
  public void stop() {
    stops_.set(true);
  }

  /**
   * Store result of a rule execution
   * @param result
   */
  public void putResult(String ruleId, Object result) {
    results_.put(ruleId, result);
  }

  public Object getResult(String ruleId) {
    return results_.get(ruleId);
  }

  protected void applyRule(Rule rule, FObject obj, FObject oldObj, Agency agency) {
    if ( rule.getAsync() ) {
      applyAsyncRule(rule, obj, oldObj);
    } else {
      ProxyX readOnlyX = new ReadOnlyDAOContext(userX_);
      rule.apply(readOnlyX, obj, oldObj, this, rule, agency);
    }
  }

  protected void applyAsyncRule(Rule rule, FObject obj, FObject oldObj) {
    // An async rule runs after the web request that triggered it has been
    // answered. Jetty 12 throws a NullPointerException on any read of a finished
    // request (a header, the server name), so a rule action that looks up a
    // theme, a locale or a session from its context would fail. The rule runs
    // as the same user, just without the request.
    final X asyncX = userX_.put(jakarta.servlet.http.HttpServletRequest.class, null);
    asyncAgency_.submit(asyncX, new ContextAgent() {
        @Override
        public void execute(X x) {
          if ( stops_.get() ) return;

          // Reload the "obj" as it might be stale by the time the async rule is
          // executed. Re-run the rule predicate on the reloaded object to ensure
          // the eligibility to execute the rule action.
          //
          // NOTE: There is no need to reload the "rule" object and re-check
          // isActive and permission as it was the rule at the time RuleEngine.execute()
          // is called that the rule engine honors and should commit to, not the
          // future version of the same rule.
          var nu = rule.getOperation() != Operation.REMOVE ? reloadObject(asyncX, obj) : obj;
          if ( ! rule.ruleF(x, oldObj, nu) ) return;

          PM pm = PM.create(getX(), RulerDAO.getOwnClassInfo(), "ASYNC", rule.getDaoKey(), rule.getId());
          var before = rule.getOperation() != Operation.REMOVE ? nu.fclone() : obj;
          rule.asyncApply(x, nu, oldObj, RuleEngine.this, rule);
          if ( rule.getOperation() != Operation.REMOVE && ! before.equals(nu) ) {
            getDelegate().put_(asyncX, nu);
          }
          pm.log(getX());
        }
      }, "Async apply rule id: " + rule.getId());
  }

  /**
   * Check if the rule is in an ACTIVE state:
   * 1) the rule is enabled
   * 2) the rule lifecycle state is active
   * 3) the rule has an action.
   *
   * @param rule    rule object to check
   * @return true if the rule is ACTIVE, false otherwise
   */
  protected boolean isRuleActive(Rule rule) {
    return rule.getEnabled() &&
           rule.getLifecycleState() == LifecycleState.ACTIVE &&
           rule.getAction() != null;
  }

  protected boolean checkPermission(Rule rule, FObject obj) {
    var user = rule.getUser(getX(), obj);

    if ( user != null ) {
      var auth = (AuthService) getX().get("auth");
      return auth.checkUser(getX(), user, "rule.read." + rule.getId());
    }

    return true;
  }

  private FObject reloadObject(X x, FObject obj) {
    var reloaded = getDelegate().find_(x, obj);
    if ( reloaded == null ) {
      return obj;
    }
    return reloaded.fclone();
  }

  /**
   * Save rule execution history to DAO.
   *
   * @param rule Reference to the executed rule
   * @param obj Reference to the object for the rule execution
   */
  public void saveHistory(Rule rule, FObject obj) {
    if ( ! rule.getSaveHistory() ) return;

    RuleHistory record = savedRuleHistory_.get(rule.getId());
    if ( record == null ) {
      record = new RuleHistory.Builder(getX())
        .setRuleId(rule.getId())
        .setObjectId(obj.getProperty("id"))
        .setObjectDaoKey(rule.getDaoKey())
        .build();
    }

    record.setResult(getResult(rule.getId()));

    if ( rule.getValidity() > 0 ) {
      Duration validity = Duration.ofDays(rule.getValidity());
      Date expirationDate = Date.from(Instant.now().plus(validity));
      record.setExpirationDate(expirationDate);
      record.setStatus(RuleHistoryStatus.SCHEDULED);
    }

    savedRuleHistory_.put(rule.getId(),
      (RuleHistory) ruleHistoryDAO_.put(record).fclone());
  }
}
