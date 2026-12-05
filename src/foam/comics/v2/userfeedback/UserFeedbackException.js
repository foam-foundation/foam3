/**
 * @license
 * Copyright 2020 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.comics.v2.userfeedback',
  name: 'UserFeedbackException',
  extends: 'foam.lang.ClientRuntimeException',
  implements: [ 'foam.comics.v2.userfeedback.UserFeedbackAware' ],

  documentation: `
    In cases where the object is not returned to client user after a request,
    a UserFeedbackException will be thrown which will chain the message at the time
    of the exception to the other feedback messages the object has collected on its
    path to the DAO
  `,

  javaCode: `
  public UserFeedbackException(UserFeedback feedback, UserFeedbackAlertType alertType) {
    setUserFeedback(feedback);
    setAlertType(alertType);
  }

  // An error notification the client translates from a locales.jrl row; getMessage() is the English text with the \${key}s filled in.
  public UserFeedbackException(String template, String... templateKV) {
    this(new UserFeedback(UserFeedbackStatus.ERROR, template, null, templateKV), UserFeedbackAlertType.NOTIFICATION);
    String message = template;
    for ( int i = 0 ; i + 1 < templateKV.length ; i += 2 ) {
      message = message.replace("\${" + templateKV[i] + "}", templateKV[i + 1]);
    }
    setMessage(message);
  }
  `,

  properties: [
    {
      class: 'FObjectProperty',
      of: 'foam.comics.v2.userfeedback.UserFeedback',
      name: 'userFeedback'
    },
    {
      class: 'Enum',
      of: 'foam.comics.v2.userfeedback.UserFeedbackAlertType',
      name: 'alertType'
    }
  ]
});
