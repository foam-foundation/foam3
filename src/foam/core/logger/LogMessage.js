/**
 * @license
 * Copyright 2018 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

foam.CLASS({
  package: 'foam.core.logger',
  name: 'LogMessage',

  documentation: 'Modelled log output.',

  javaImports: [
    'foam.lang.X',
    'foam.log.LogLevel',
    'foam.core.auth.User'
  ],

  tableColumns: [
    'created',
    'severity',
    'message'
  ],

  searchColumns: [
    'hostname',
    'created',
    'severity',
    'message'
  ],

  javaCode: `
    // EmptyX: AUIDGenerator logs its machine id, and through the app logger that would build a LogMessage.
    protected static final foam.util.AUIDGenerator ID_GENERATOR = new foam.util.AUIDGenerator(foam.lang.EmptyX.instance(), "logMessage");

    protected static ThreadLocal<foam.util.FastTimestamper> timestamper_ = new ThreadLocal<foam.util.FastTimestamper>() {
      @Override
      protected foam.util.FastTimestamper initialValue() {
        foam.util.FastTimestamper ft = new foam.util.FastTimestamper();
        return ft;
      }
    };
  `,

  properties: [
    {
      name: 'hostname',
      shortName: 'h',
      class: 'String',
      visibility: 'RO',
    },
    {
      name: 'created',
      shortName: 'c',
      class: 'Long',
      visibility: 'RO',
      javaFactory: 'return System.currentTimeMillis();',
      tableWidth: 180,
      view: 'foam.u2.view.date.ROMillisecondView',
      tableCellFormatter: function(value, obj, axiom) {
        this.add(new Date(value).toISOString());
      }
    },
    {
      class: 'Reference',
      of: 'foam.core.auth.User',
      name: 'createdBy',
      shortName: 'cb',
      documentation: `The unique identifier of the user.`,
      visibility: 'RO',
      tableCellFormatter: function(value, obj, axiom) {
        this.__subSubContext__.userDAO
          .find(value)
          .then((user) => {
            if ( user ) {
              this.add(user.legalName);
            }
          })
          .catch((error) => {
            this.add(value);
          });
      }
    },
    {
      class: 'Reference',
      of: 'foam.core.auth.User',
      name: 'createdByAgent',
      shortName: 'ca',
      documentation: `The unique identifier of the agent`,
      visibility: 'RO',
      tableCellFormatter: function(value, obj, axiom) {
        this.__subSubContext__.userDAO
          .find(value)
          .then((user) => {
            if ( user ) {
              this.add(user.legalName);
            }
          })
          .catch((error) => {
            this.add(value);
          });
      }
    },
    {
      name: 'thread',
      shortName: 't',
      class: 'String',
      visibility: 'RO',
      javaFactory: `return Thread.currentThread().getName();`,
    },
    {
      name: 'severity',
      shortName: 's',
      class: 'Enum',
      of: 'foam.log.LogLevel',
      javaFormatJSON: 'formatter.output(get_(obj).getName());',
      updateVisibility: 'RO',
      tableCellFormatter: function(severity, obj, axiom) {
         this
          .start()
            .setAttribute('title', severity.label)
            .add(severity.label)
            .style({ color: severity.color })
          .end();
      },
      tableWidth: 90
    },
    {
      name: 'id',
      class: 'String',
      documentation: 'AUID, so messages store-and-forwarded from several instances never share an id.',
      visibility: 'HIDDEN',
      factory: function() { return foam.uuid.randomGUID(); },
      javaFactory: 'return ID_GENERATOR.getNextString();'
    },
    {
      name: 'message',
      shortName: 'm',
      class: 'String',
      label: 'Log Message',
      view: { class: 'foam.u2.tag.TextArea', rows: 10, cols: 100 },
      updateVisibility: 'RO'
    },
    // TODO: implement via an additional method on Logger logger.flag(x, y).log(message)
    // {
    //   name: 'flags',
    //   class: 'Map'
    // },
    // {
    //   name: 'exception',
    //   class: 'Object',
    //   view: { class: 'foam.u2.view.PreView' },
    //   updateVisibility: 'RO'
    // }
  ],

  methods: [
    {
      name: 'toString',
      javaCode: `
      StringBuilder sb = new StringBuilder();
      sb.append(timestamper_.get().createTimestamp(getCreated()));
      sb.append(",");
      sb.append(getThread());
      sb.append(",");
      sb.append(getSeverity());
      sb.append(",");
      sb.append(getMessage());
      return sb.toString();
      `
    }
  ]
});
