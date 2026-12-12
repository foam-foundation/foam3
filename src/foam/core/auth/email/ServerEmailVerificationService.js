/**
 * @license
 * Copyright 2022 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.auth.email',
  name: 'ServerEmailVerificationService',
  implements: [ 'foam.core.auth.email.EmailVerificationService' ],

  javaImports: [
    'foam.lang.X',
    'foam.dao.DAO',
    'foam.dao.ArraySink',
    'foam.core.auth.AuthenticationException',
    'foam.core.auth.DuplicateEmailException',
    'foam.core.auth.User',
    'foam.core.auth.UserNotFoundException',
    'foam.core.logger.Logger',
    'foam.core.notification.email.EmailMessage',
    'foam.core.session.Session',
    'foam.mlang.predicate.Predicate',
    'foam.util.SafetyUtil',
    'foam.util.SecurityUtil',
    'java.security.SecureRandom',
    'java.util.Calendar',
    'java.util.HashMap',
    'java.util.List',
    'static foam.mlang.MLang.*'
  ],

  constants: [
    { name: 'TIMEOUT', type: 'Integer', value: 30 },
    { name: 'DEFAULT_MAX_ATTEMPTS', type: 'Integer', value: 5 },
    { name: 'VERIFY_EMAIL_TEMPLATE', type: 'String', value: 'verifyEmailByCode' }
  ],

  messages: [
    { name: 'INVALID_CODE', message: 'This code is no longer valid.'},
    { name: 'INCORRECT_CODE', message: 'Incorrect code.'}
  ],

  methods: [
    {
      name: 'findUser',
      args: 'Context x, String identifier, String userName',
      type: 'foam.core.auth.User',
      javaCode: `
        String spid = (String) foam.lang.XLocator.get().get("spid");
        Predicate identifierPredicate = SafetyUtil.isEmpty(userName) ? 
          OR(EQ(User.EMAIL, identifier), EQ(User.USER_NAME, identifier)) :
          AND(EQ(User.EMAIL, identifier), EQ(User.USER_NAME, userName));
        DAO userDAO = ((DAO) x.get("localUserDAO")).where(
          AND(
            identifierPredicate,
            EQ(User.LOGIN_ENABLED, true),
            OR(
              EQ(User.LIFECYCLE_STATE, foam.core.auth.LifecycleState.ACTIVE),
              EQ(User.LIFECYCLE_STATE, foam.core.auth.LifecycleState.PENDING)
            ),
            OR(EQ(spid, null), EQ(User.SPID, spid)) // null check done for running in test mode as we don't always set up spid
          ))
          .limit(2);
        List list = ((ArraySink) userDAO.select(new ArraySink())).getArray();
        if ( list == null || list.size() == 0 ) {
          throw new UserNotFoundException();
        }

        if ( list.size() > 1 ) {
          ((Logger) x.get("logger")).warning(this.getClass().getSimpleName(), "verifyByCode", "multiple valid users found for identifier: ", identifier, ", userName: ", userName);

          if ( SafetyUtil.isEmpty(userName) ) throw new DuplicateEmailException();

          list = ((ArraySink) userDAO
            .where(EQ(User.USER_NAME, userName))
            .select(new ArraySink()))
            .getArray();
          if ( list == null || list.size() == 0 ) {
            throw new UserNotFoundException();
          }
        }
        return (User) list.get(0);
      `
    },
    {
      name: 'verifyUserByCode',
      javaCode: `
        sendCode(x, user, emailTemplate);
      `
    },
    {
      name: 'verifyByCode',
      javaCode: `
        User user = findUser(x, identifier, userName);
        return sendCode(x, user, emailTemplate);
      `
    },
    {
      name: 'sendCode',
      type: 'String',
      args: 'Context x, User user, String emailTemplate',
      javaCode: `
        if ( SafetyUtil.isEmpty(emailTemplate) ) emailTemplate = this.VERIFY_EMAIL_TEMPLATE;
        Calendar calendar = Calendar.getInstance();
        calendar.add(java.util.Calendar.MINUTE, this.TIMEOUT);
        EmailVerificationCode code = new EmailVerificationCode.Builder(x)
          .setVerificationCode(generateCode())
          .setEmail(user.getEmail())
          .setUserName(user.getUserName())
          .setExpiry(calendar.getTime())
          .setVerificationAttempts(0)
          .setMaxAttempts(DEFAULT_MAX_ATTEMPTS)
          .build();

        DAO verificationCodeDAO = (DAO) x.get("emailVerificationCodeDAO");
        code = (EmailVerificationCode) verificationCodeDAO.put(code);

        EmailMessage message = new EmailMessage();
        message.setTo(new String[]{user.getEmail()});
        message.setUser(user.getId());
        HashMap<String, Object> args = new HashMap<>();
        args.put("name", SafetyUtil.isEmpty(user.getFirstName()) ? user.getUserName() : user.getFirstName());
        args.put("code", code.getVerificationCode());
        args.put("expiry", code.getExpiry());
        args.put("templateSource", this.getClass().getName());
        args.put("template", emailTemplate);
        message.setTemplateArguments(args);
        ((DAO) getX().get("emailMessageDAO")).put(message);
        return user.getEmail();
      `
    },
    {
      name: 'verifyUserEmail',
      javaCode: `
        User user = findUser(x, identifier, userName);

        processCode(x, user, verificationCode);

        if ( ! user.getEmailVerified() ) {
          user = (User) user.fclone();
          user.setEmailVerified(true);
          ((DAO) x.get("localUserDAO")).put(user);
        }

        if ( signIn ) {
          var session = x.get(Session.class);
          session.setUserId(user.getId());
          session.setContext(session.applyTo(session.getContext()));
          ((DAO) x.get("localSessionDAO")).put(session);
        }
        return true;
      `
    },
    {
      name: 'verifyCode',
      javaCode: `
        User user = findUser(x, identifier, userName);
        return verifyCode(x, user, verificationCode);
      `
    },
    {
      name: 'generateCode',
      type: 'String',
      javaCode: `
        SecureRandom random = SecurityUtil.GetSecureRandom();
        StringBuilder code = new StringBuilder();
        for ( int i = 0 ; i < 6 ; i++ ) {
          code.append(random.nextInt(10));
        }
        return code.toString();
      `
    }
  ],

  axioms: [
    {
      name: 'javaExtras',
      buildJavaClass: function(cls) {
        cls.extras.push(foam.java.Code.create({
          data: `
            public void processCode(foam.lang.X x, User user, String verificationCode) {
              try {
                verifyCode(x, user, verificationCode);
              } finally {
                var dao  = (DAO) x.get("emailVerificationCodeDAO");
                var code = (EmailVerificationCode) dao.find(AND(
                  EQ(EmailVerificationCode.EMAIL, user.getEmail()),
                  EQ(EmailVerificationCode.USER_NAME, user.getUserName())
                ));

                if ( code != null ) {
                  dao.remove(code);
                }
              }
            }

            public boolean verifyCode(foam.lang.X x, User user, String verificationCode) {
              DAO verificationCodeDAO = (DAO) x.get("emailVerificationCodeDAO");
              Calendar c = Calendar.getInstance();
              EmailVerificationCode code = (EmailVerificationCode) verificationCodeDAO.find(AND(
                EQ(EmailVerificationCode.EMAIL, user.getEmail()),
                EQ(EmailVerificationCode.USER_NAME, user.getUserName()),
                GT(EmailVerificationCode.EXPIRY, c.getTime()),
                GT(EmailVerificationCode.MAX_ATTEMPTS, EmailVerificationCode.VERIFICATION_ATTEMPTS)
              ));

              if ( code == null )
                throw new VerificationCodeException(this.INVALID_CODE);

              if ( ! code.getVerificationCode().equals(verificationCode) ) {
                code = (EmailVerificationCode) code.fclone();
                code.setVerificationAttempts(code.getVerificationAttempts() + 1);
                verificationCodeDAO.put(code);

                var remaining = code.getMaxAttempts() - code.getVerificationAttempts();
                var exception = new VerificationCodeException(this.INCORRECT_CODE);
                exception.setRemainingAttempts(remaining);
                throw exception;
              }
              return true;
            }
          `
        }));
      }
    }
  ]
});

