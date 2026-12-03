
  /**
 * @license
 * Copyright 2022 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

 foam.CLASS({
  package: 'foam.core.auth.resetPassword',
  name: 'ResetPasswordByToken',
  extends: 'foam.core.auth.resetPassword.ResetPassword',

  documentation: 'Reset Password By Token Model',

  imports: [
    'ctrl',
    'resetPasswordToken',
    'notify'
  ],

  requires: [
    'foam.log.LogLevel',
    'foam.core.auth.User'
  ],

  constants: [
    {
      name: 'TOKEN_PARAM',
      documentation: 'Query parameter that carries the token in the reset password link.',
      type: 'String',
      value: 'resetPasswordToken'
    }
  ],

  messages: [
    {
      name: 'INVALID_TOKEN',
      messageMap: {
        en: 'Invalid token',
        fr: 'Jeton invalide'
      }
    },
    {
      name: 'TOKEN_ALREADY_USED',
      messageMap: {
        en: 'Token already used',
        fr: 'Jeton déjà utilisé'
      }
    },
    {
      name: 'TOKEN_EXPIRED',
      messageMap: {
        en: 'Token expired',
        fr: 'Jeton expiré'
      }
    }
  ],

  properties: [
    {
      class: 'String',
      name: 'token',
      factory: function() {
        const searchParams = new URLSearchParams(location.search);
        return searchParams.get(this.TOKEN_PARAM);
      },
      hidden: true
    }
  ],

  methods: [
    function init() {
      this.resetPasswordToken.validateToken(null, this.token)
        .catch((err) => {
          this.loadingError = this[err.message] || err.message;
        });
    },
  ],

  actions: [
    {
      name: 'resetPassword',
      label: { en: 'Confirm', fr: 'Confirmer' },
      buttonStyle: 'PRIMARY',
      section: 'resetPasswordSection',
      isEnabled: function(errors_) {
        return ! errors_;
      },
      isAvailable: function(showSubmitAction) {
        return showSubmitAction;
      },
      code: function(X) {
        const user = this.User.create({
          desiredPassword: this.newPassword
        });

        this.resetPasswordToken.processToken(null, user, this.token)
        .then((_) => {
          this.finalRedirectionCall();

          this.notify(this.SUCCESS_MSG_TITLE, '', this.SUCCESS_MSG, true);
        }).catch((err) => {
          this.notify(err.data, this.ERROR_MSG, this.LogLevel.ERROR, true);
        });
      }
    }
  ]
});
