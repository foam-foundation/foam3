/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

package foam.core.ai.mcp;

import foam.lang.*;
import foam.core.*;
import foam.dao.*;
import foam.lib.*;
import foam.lib.json.Outputter;
import foam.lib.json.JSONParser;
import foam.lib.formatter.JSONFObjectFormatter;
import foam.core.boot.CSpec;
import foam.core.http.WebAgent;
import foam.core.logger.Logger;
import foam.mlang.predicate.Predicate;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.*;
import foam.box.Envelope;
import foam.box.RPCErrorMessage;
import foam.box.RPCMessage;
import foam.box.RPCReturnMessage;
import foam.box.RemoteException;
import foam.box.Skeleton;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.Parameter;
import java.util.*;
import jakarta.servlet.http.*;
import static foam.mlang.MLang.*;

/**
 * Model Context Protocol (MCP) server implemented as a FOAM WebAgent.
 *
 * Exposes the entire FOAM CORE through 5 tools that mirror the DAO interface:
 *   dao_select, dao_find, dao_put, dao_remove, dao_getOf
 * and 2 that call any other served service through its interface:
 *   service_call, service_getOf
 *
 * The MCP client bootstraps by selecting from "cSpecDAO" — the same DAO
 * interface as everything else — to discover all available DAOs. It calls
 * dao_getOf on any DAO to learn its model schema. No special discovery
 * mechanism needed; the uniform interface IS the discovery mechanism.
 *
 * Queries use AQL (Anthropic-friendly text) rather than JSON MLang trees.
 * Select uses ArraySink by default, with optional JSON Sink composition
 * for server-side aggregation (COUNT, SUM, GROUP_BY, etc.).
 *
 * Authorization is inherited: the Session and GRANT permissions flow
 * through X, so DAO operations are automatically permission-scoped.
 *
 * Transport: Streamable HTTP (JSON-RPC 2.0 over POST)
 * Protocol: MCP 2025-03-26
 *
 * Resources:
 *   https://modelcontextprotocol.io/docs/learn/server-concepts
 *   https://www.simple-is-better.org/json-rpc/
 *   https://www.jsonrpc.org/
 *   https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/schema/2025-11-25/schema.json
 *   https://modelcontextprotocol.io/specification/2026-07-28/changelog
 */
public class MCPWebAgent
  implements WebAgent
{

  protected static final String        MCP_VERSION   = "2025-03-26";
  protected static final int           DEFAULT_LIMIT = 1000;
  protected static final int           MAX_LIMIT     = 10000;
  protected static final ObjectMapper  MAPPER        = new ObjectMapper();

  // Maps tool name → Flow primary key whose first markdown block is the tool description.
  // Null entry = use the hard-coded description from TOOLS as fallback.
  protected static final Map<String,String> TOOL_DOC_FLOWS = Map.of(
    "dao_select", "MCP:dao_select",
    "dao_find",   "MCP:dao_find",
    "dao_put",    "MCP:dao_put",
    "dao_remove", "MCP:dao_remove",
    "dao_getOf",  "MCP:dao_getOf",
    "service_call",  "MCP:service_call",
    "service_getOf", "MCP:service_getOf"
  );

  // Shared reference markdown (flow) appended to every tool description at tools/list,
  // so clients see the FOAM type to JSON encodings regardless of which tool they read.
  protected static final String DATA_TYPES_FLOW = "MCP:dataTypes";

  // ─── Tool Definitions ─────────────────────────────────────────────────────────
  //
  // The DAO interface + getOf(), and the same pair for any other served service.
  // The client starts with "cSpecDAO" and discovers everything else.

  protected static final List<Map<String,Object>> TOOLS = List.of(

    tool("dao_select", "",
      Map.of("type", "object",
        "properties", Map.of(
          "dao",   Map.of("type", "string", "description", "DAO name (e.g. 'cSpecDAO', 'userDAO')"),
          "query", Map.of("type", "string", "description",
            "AQL query string. Examples: "
            + "'firstName=\"Kevin\"', "
            + "'status=ACTIVE AND age>18', "
            + "'amount>=1000 OR priority=HIGH'. "
            + "Omit to return all records."),
          "skip",  Map.of("type", "integer", "description", "Number of results to skip (pagination)"),
          "limit", Map.of("type", "integer", "description", "Max results to return (default 100, max 1000)"),
          "sink",  Map.of("type", "object", "description",
            "Optional FOAM Sink as JSON for server-side aggregation. "
            + "Default is ArraySink. Examples: "
            + "{\"class\":\"foam.mlang.sink.Count\"}, "
            + "{\"class\":\"foam.mlang.sink.GroupBy\",\"arg1\":\"status\",\"arg2\":{\"class\":\"foam.mlang.sink.Count\"}}"),
          "orderBy", Map.of("type", "object", "description",
            "Optional sort order. Single field ascending: {\"class\":\"__Property__\",\"forClass_\":\"...\",\"name\":\"field\"}. "
            + "Descending: {\"class\":\"foam.mlang.order.Desc\",\"arg1\":{...}}. "
            + "Multiple fields: {\"class\":\"foam.mlang.order.ThenBy\",\"head\":{...},\"tail\":{...}}."),
          "predicate", Map.of("type", "object", "description",
            "Optional FOAM MLang Predicate as JSON, used directly without query parsing. "
            + "Example: {\"class\":\"foam.mlang.predicate.ContainsIC\",\"arg1\":{\"class\":\"__Property__\",\"forClass_\":\"...\",\"name\":\"name\"},\"arg2\":{\"class\":\"foam.mlang.Constant\",\"value\":\"abc\"}}. "
            + "ANDs with 'query' when both are given.")),
        "required", List.of("dao"))),

    tool("dao_find", "",
      Map.of("type", "object",
        "properties", Map.of(
          "dao", Map.of("type", "string", "description", "DAO name"),
          "id",  Map.of("type", "string", "description", "Object ID")),
        "required", List.of("dao", "id"))),

    tool("dao_put", "",
      Map.of("type", "object",
        "properties", Map.of(
          "dao",    Map.of("type", "string", "description", "DAO name"),
          "object", Map.of("type", "object", "description", "Object as JSON with 'class' property")),
        "required", List.of("dao", "object"))),

    tool("dao_remove", "",
      Map.of("type", "object",
        "properties", Map.of(
          "dao", Map.of("type", "string", "description", "DAO name"),
          "id",  Map.of("type", "string", "description", "Object ID")),
        "required", List.of("dao", "id"))),

    tool("dao_getOf", "",
      Map.of("type", "object",
        "properties", Map.of(
          "dao", Map.of("type", "string", "description", "DAO name")),
        "required", List.of("dao"))),

    tool("service_call", "",
      Map.of("type", "object",
        "properties", Map.of(
          "service", Map.of("type", "string", "description", "Service name (e.g. 'nextDateService')"),
          "method",  Map.of("type", "string", "description", "Method name, as service_getOf lists it"),
          "args",    Map.of("type", "object", "description",
            "Arguments by name, as service_getOf lists them. An object argument is JSON with an optional 'class'.")),
        "required", List.of("service", "method"))),

    tool("service_getOf", "",
      Map.of("type", "object",
        "properties", Map.of(
          "service", Map.of("type", "string", "description", "Service name")),
        "required", List.of("service")))
  );


  // ─── WebAgent Entry Point ─────────────────────────────────────────────────────

  @Override
  public void execute(X x) {
    HttpServletRequest  req  = x.get(HttpServletRequest.class);
    HttpServletResponse resp = x.get(HttpServletResponse.class);
    PrintWriter         out  = x.get(PrintWriter.class);

    resp.setContentType("application/json");
    resp.setHeader("Cache-Control", "no-store");

    try {
      String body   = readBody(req);
      Object parsed = MAPPER.readValue(body, Object.class);

      if ( parsed instanceof List<?> batch ) {
        // JSON-RPC batch request — process each, omit responses for notifications
        List<Object> responses = new ArrayList<>();
        for ( Object item : batch ) {
          Map<String,Object> response = processSingle(x, asMap(item));
          if ( response != null ) responses.add(response);
        }
        out.print(mapToJSONString(responses));
        out.flush();
      } else {
        // Single request
        Map<String,Object> response = processSingle(x, asMap(parsed));
        if ( response == null ) {
          resp.setStatus(HttpServletResponse.SC_NO_CONTENT);
        } else {
          out.print(mapToJSONString(response));
          out.flush();
        }
      }
    } catch ( Throwable t ) {
      Logger logger = (Logger) x.get("logger");

      logger.error("MCPWebAgent", t);
      out.print(mapToJSONString(Map.of(
        "jsonrpc", "2.0",
        "id",      "unknown",
        "error",   Map.of("code", -32700, "message", t.getMessage() != null ? t.getMessage() : "Parse error")
      )));
      out.flush();
    }
  }

  /** Process a single JSON-RPC request map. Returns null for notifications (no id). */
  @SuppressWarnings("unchecked")
  protected Map<String,Object> processSingle(X x, Map<String,Object> rpc) {
    Logger logger = (Logger) x.get("logger");
    Object id     = rpc.get("id");
    try {
      String             method = (String) rpc.get("method");
      Map<String,Object> params = asMap(rpc.get("params"));

      // Notifications (no id) — no response
      if ( id == null ) return null;

      Object result = dispatch(x, method, params);
      return Map.of("jsonrpc", "2.0", "id", id, "result", result);

    } catch ( MCPError e ) {
      if ( id == null ) return null;
      return errorResponse(id, e.code, e.getMessage());
    } catch ( Throwable t ) {
      logger.error("MCPWebAgent", t);
      if ( id == null ) return null;
      return errorResponse(id, -32603, t.getMessage() != null ? t.getMessage() : "Internal error");
    }
  }

  protected Map<String,Object> errorResponse(Object id, int code, String message) {
    return Map.of(
      "jsonrpc", "2.0",
      "id",      id,
      "error",   Map.of("code", code, "message", message != null ? message : "Internal error")
    );
  }


  // ─── JSON-RPC Dispatch ────────────────────────────────────────────────────────

  protected Object dispatch(X x, String method, Map<String,Object> params) {
    return switch ( method ) {
      case "initialize" -> handleInitialize();
      case "tools/list" -> handleToolsList(x);
      case "tools/call" -> handleToolCall(x, params);
      default -> throw new MCPError(-32601, "Method not found: " + method);
    };
  }

  protected Map<String,Object> handleInitialize() {
    return Map.of(
      "protocolVersion", MCP_VERSION,
      "capabilities",    Map.of("tools", Map.of("listChanged", false)),
      "serverInfo",      Map.of("name", "foam-mcp", "version", "1.0.0")
    );
  }

  @SuppressWarnings("unchecked")
  protected Map<String,Object> handleToolsList(X x) {
    // Shared JSON data-types reference, appended to every tool description.
    String jsonTypes = findFlowMarkdown(x, DATA_TYPES_FLOW);

    List<Map<String,Object>> tools = new ArrayList<>();
    for ( Map<String,Object> t : TOOLS ) {
      String name   = (String) t.get("name");
      String flowId = TOOL_DOC_FLOWS.get(name);
      String desc   = flowId != null ? findFlowMarkdown(x, flowId) : "";
      if ( jsonTypes != null && ! jsonTypes.isBlank() ) {
        desc = (desc == null || desc.isBlank()) ? jsonTypes : desc + "\n\n" + jsonTypes;
      }
      tools.add(tool(name, desc != null ? desc : "", (Map<String,Object>) t.get("inputSchema")));
    }
    return Map.of("tools", tools);
  }

  @SuppressWarnings("unchecked")
  protected String findFlowMarkdown(X x, String flowId) {
    try {
      DAO      flowDAO = (DAO) x.get("flowDAO");
      if ( flowDAO == null ) return null;
      FObject  flow    = (FObject) flowDAO.find(flowId);
      if ( flow == null ) return null;
      PropertyInfo scriptProp = (PropertyInfo) flow.getClassInfo().getAxiomByName("script");
      String script = (String) scriptProp.get(flow);
      if ( script == null || script.isBlank() ) return null;
      List<Map<String,Object>> blocks = MAPPER.readValue(script, List.class);
      StringBuilder sb = new StringBuilder();
      for ( Map<String,Object> block : blocks ) {
        if ( "markdown".equals(block.get("cmd")) ) {
          Map<String,Object> value = asMap(block.get("value"));
          String md = (String) value.get("markdown");
          if ( md != null ) { if ( sb.length() > 0 ) sb.append("\n\n"); sb.append(md); }
        }
      }
      if ( sb.length() > 0 ) return sb.toString();
    } catch ( Throwable t ) {}
    return null;
  }

  protected Object handleToolCall(X x, Map<String,Object> params) {
    String             name = (String) params.get("name");
    Map<String,Object> args = asMap(params.get("arguments"));

    Object result = switch ( name ) {
      case "dao_select" -> daoSelect(x, requireString(args, "dao"), args);
      case "dao_find"   -> daoFind(x, requireString(args, "dao"), args.get("id"));
      case "dao_put"    -> daoPut(x, requireString(args, "dao"), asMap(args.get("object")));
      case "dao_remove" -> daoRemove(x, requireString(args, "dao"), args.get("id"));
      case "dao_getOf"  -> daoGetOf(x, requireString(args, "dao"));
      case "service_call"  -> serviceCall(x, requireString(args, "service"), requireString(args, "method"), asMap(args.get("args")));
      case "service_getOf" -> serviceGetOf(x, requireString(args, "service"));
      default -> throw new MCPError(-32602, "Unknown tool: " + name);
    };

    return toolResult(result);
  }


  // ─── Tool Implementations ─────────────────────────────────────────────────────

  /** Select from a DAO with optional AQL query, pagination, and sink. */
  protected Object daoSelect(X x, String daoName, Map<String,Object> args) {
    DAO dao = requireDAO(x, daoName);

    // AQL query → MLang predicate
    String query = (String) args.get("query");
    if ( query != null && ! query.trim().isEmpty() ) {
      Predicate predicate = AQL(query.trim());
      dao = dao.where(predicate);
    }

    // Serialized MLang predicate, used directly — no query-language parsing.
    Object predicateSpec = args.get("predicate");
    if ( predicateSpec != null ) {
      FObject po = jsonToFObject(x, asMap(predicateSpec));
      if ( ! ( po instanceof Predicate ) ) {
        throw new MCPError(-32602, "predicate must be a foam.mlang.predicate.Predicate");
      }
      dao = dao.where((Predicate) po);
    }

    // OrderBy
    Object orderBySpec = args.get("orderBy");
    if ( orderBySpec != null ) {
      FObject comparator = jsonToFObject(x, asMap(orderBySpec));
      if ( comparator instanceof foam.mlang.order.Comparator ) {
        dao = dao.orderBy((foam.mlang.order.Comparator) comparator);
      }
    }

    // Pagination
    int skip  = args.containsKey("skip")  ? ((Number) args.get("skip")).intValue()  : 0;
    int limit = args.containsKey("limit") ? ((Number) args.get("limit")).intValue() : DEFAULT_LIMIT;
    limit = Math.min(limit, MAX_LIMIT);
    dao = dao.skip(skip).limit(limit);

    // Sink: custom JSON sink or default ArraySink
    Sink sink = buildSink(x, args.get("sink"));
    sink = (Sink) dao.select(sink);

    // Format result based on sink type
    return formatSinkResult(x, sink, skip, limit);
  }

  /** Find a single object by primary key. */
  protected Object daoFind(X x, String daoName, Object id) {
    DAO    dao = requireDAO(x, daoName);
    Object obj = dao.find(parseId(dao, id));
    if ( obj == null ) throw new MCPError(-32602, "Not found: " + id + " in " + daoName);
    return fObjectToJSON(x, (FObject) obj);
  }

  /** Create or update an object. */
  protected Object daoPut(X x, String daoName, Map<String,Object> objectData) {
    DAO     dao    = requireDAO(x, daoName);
    FObject obj    = jsonToFObject(x, objectData);
    if ( obj == null ) {
      throw new MCPError(-32602,
        "Could not parse object. Ensure 'class' is set to: " + dao.getOf().getId());
    }
    FObject result = dao.put(obj);
    return fObjectToJSON(x, result);
  }

  /** Remove an object by primary key. */
  protected Object daoRemove(X x, String daoName, Object id) {
    DAO    dao = requireDAO(x, daoName);
    FObject obj = dao.find(parseId(dao, id));
    if ( obj == null ) throw new MCPError(-32602, "Not found: " + id + " in " + daoName);
    dao.remove(obj);
    return Map.of("removed", true, "id", String.valueOf(id));
  }

  /**
   * Return the model schema for a DAO's getOf().
   * This is how the MCP client learns what properties a DAO holds,
   * what types they are, and how to construct valid queries and objects.
   */
  protected Map<String,Object> daoGetOf(X x, String daoName) {
    DAO       dao = requireDAO(x, daoName);
    ClassInfo of  = dao.getOf();

    Map<String,Object> schema = new LinkedHashMap<>();
    schema.put("class", of.getId());
    //    schema.put("label", of.getLabel());

    List<Map<String,Object>> props = new ArrayList<>();
    List axioms = of.getAxiomsByClass(PropertyInfo.class);

    for ( Object axiom : axioms ) {
      PropertyInfo prop = (PropertyInfo) axiom;
      Map<String,Object> p = new LinkedHashMap<>();
      p.put("name",  prop.getName());
      p.put("type",  prop.getValueClass().getSimpleName());
      //      p.put("label", prop.getLabel());

      if ( prop.getRequired() )                                     p.put("required", true);
      //      if ( prop.getHelp() != null && ! prop.getHelp().isEmpty() )   p.put("help", prop.getHelp());

      // TODO: Enum values for enum-typed properties
      // TODO: Relationship targets for Reference properties (targetDAOKey)

      props.add(p);
    }
    schema.put("properties", props);

    return schema;
  }

  /**
   * Call a method of a served service through the CSpec's own skeleton, as its box does, in the
   * caller's context. The result goes through the same filtered formatter as dao_find.
   */
  protected Object serviceCall(X x, String serviceName, String methodName, Map<String,Object> args) {
    CSpec  cspec  = requireServiceSpec(x, serviceName);
    Method method = null;
    for ( Method m : getServedMethods(cspec) ) if ( m.getName().equals(methodName) ) method = m;
    if ( method == null ) throw new MCPError(-32602, "Method not found: " + methodName + " on " + serviceName);

    // The skeleton reads each argument at its position and supplies the context itself.
    Parameter[] params = method.getParameters();
    Object[]    values = new Object[params.length];
    for ( int i = 0 ; i < params.length ; i++ ) {
      if ( ! X.class.isAssignableFrom(params[i].getType()) ) values[i] = toArgument(x, params[i], args.get(params[i].getName()));
    }

    Skeleton skeleton;
    try {
      skeleton = (Skeleton) Class.forName(cspec.getBoxClass()).getDeclaredConstructor().newInstance();
    } catch ( ReflectiveOperationException e ) {
      throw new RuntimeException(e);
    }
    if ( skeleton instanceof ContextAware ) ((ContextAware) skeleton).setX(x);
    skeleton.setServiceName(serviceName);
    Object service = x.get(serviceName);
    skeleton.setDelegateFactory(fx -> service);

    RPCMessage rpc = new RPCMessage();
    rpc.setName(methodName);
    rpc.setArgs(values);
    Object[] reply = new Object[1];
    skeleton.send(new Envelope(x, rpc, envelope -> reply[0] = envelope.getMessage()));

    if ( reply[0] instanceof RPCErrorMessage ) {
      Object error = ((RPCErrorMessage) reply[0]).getData();
      if ( error instanceof RemoteException ) {
        RemoteException remote = (RemoteException) error;
        throw remote.getException() instanceof RuntimeException ? (RuntimeException) remote.getException() : remote;
      }
      throw new RuntimeException(String.valueOf(error));
    }
    Object result = reply[0] instanceof RPCReturnMessage ? ((RPCReturnMessage) reply[0]).getData() : null;
    return new RawJson(valueToJSON(x, result));
  }

  /** The methods of a served service, with their argument names and types. */
  protected Map<String,Object> serviceGetOf(X x, String serviceName) {
    CSpec cspec = requireServiceSpec(x, serviceName);

    List<Map<String,Object>> methods = new ArrayList<>();
    for ( Method m : getServedMethods(cspec) ) {
      List<Map<String,Object>> margs = new ArrayList<>();
      for ( Parameter p : m.getParameters() ) {
        if ( X.class.isAssignableFrom(p.getType()) ) continue;
        margs.add(Map.of("name", p.getName(), "type", typeName(p.getType())));
      }
      Map<String,Object> md = new LinkedHashMap<>();
      md.put("name",    m.getName());
      md.put("args",    margs);
      md.put("returns", typeName(m.getReturnType()));
      methods.add(md);
    }
    methods.sort(Comparator.comparing(m -> (String) m.get("name")));

    Map<String,Object> schema = new LinkedHashMap<>();
    schema.put("service",   serviceName);
    schema.put("interface", getServiceInterface(cspec).getName());
    schema.put("methods",   methods);
    return schema;
  }

  /**
   * A served service with a skeleton, after the same service.<name> check SessionServerBox makes
   * before the skeleton runs.
   */
  protected CSpec requireServiceSpec(X x, String name) {
    CSpec cspec = (CSpec) ((DAO) x.get("AuthenticatedCSpecDAO")).inX(x)
      .where(EQ(foam.core.boot.CSpec.SERVE, true))
      .find(name);
    if ( cspec == null ) throw new MCPError(-32602, "Service specification not found: " + name);
    cspec.checkAuthorization(x);
    getServiceInterface(cspec);
    return cspec;
  }

  /** The interface a skeleton serves: FooSkeleton serves Foo (foam/java/Skeleton.js). */
  protected Class getServiceInterface(CSpec cspec) {
    String box = cspec.getBoxClass();
    if ( box != null && box.endsWith("Skeleton") ) {
      try {
        Class of = Class.forName(box.substring(0, box.length() - "Skeleton".length()));
        // A DAO goes through the dao_* tools, which apply its own authorization.
        if ( of.isInterface() && ! DAO.class.isAssignableFrom(of) ) return of;
      } catch ( ClassNotFoundException e ) {
        // Flow through to MCPError below.
      }
    }
    throw new MCPError(-32602, "Not a service with an interface: " + cspec.getName() + "; use the dao_* tools for a DAO");
  }

  /** The skeleton serves only its interface's own methods, not inherited ones. */
  protected List<Method> getServedMethods(CSpec cspec) {
    List<Method> methods = new ArrayList<>();
    for ( Method m : getServiceInterface(cspec).getDeclaredMethods() ) {
      if ( ! Modifier.isStatic(m.getModifiers()) ) methods.add(m);
    }
    return methods;
  }

  /** Converts an argument from its JSON value to the parameter's type. */
  protected Object toArgument(X x, Parameter param, Object value) {
    Class  type = param.getType();
    String name = param.getName();
    if ( value == null ) {
      if ( type.isPrimitive() ) throw new MCPError(-32602, "Missing required argument: " + name);
      return null;
    }
    if ( FObject.class.isAssignableFrom(type) ) {
      // FOAM's JSON parser reads the class only as the first key.
      Map<String,Object> data = new LinkedHashMap<>();
      data.put("class", type.getName());
      data.putAll(asMap(value));
      FObject obj = jsonToFObject(x, data);
      if ( ! type.isInstance(obj) ) throw new MCPError(-32602, "Argument " + name + " must be a " + type.getName());
      return obj;
    }
    if ( type.isEnum() ) {
      String s = String.valueOf(value);
      for ( Object c : type.getEnumConstants() ) {
        if ( ((Enum) c).name().equals(s) ) return c;
        if ( c instanceof FEnum && String.valueOf(((FEnum) c).getOrdinal()).equals(s) ) return c;
      }
      throw new MCPError(-32602, "Argument " + name + ": no " + type.getSimpleName() + " named " + s);
    }
    if ( type == String.class ) return String.valueOf(value);
    if ( type == boolean.class || type == Boolean.class ) return Boolean.valueOf(String.valueOf(value));
    if ( value instanceof Number n ) {
      if ( type == long.class   || type == Long.class    ) return n.longValue();
      if ( type == int.class    || type == Integer.class ) return n.intValue();
      if ( type == double.class || type == Double.class  ) return n.doubleValue();
      if ( type == float.class  || type == Float.class   ) return n.floatValue();
      if ( type == Date.class ) return new Date(n.longValue());
    }
    throw new MCPError(-32602, "Argument " + name + ": cannot pass " + value + " as " + type.getSimpleName());
  }

  protected String typeName(Class type) {
    return FObject.class.isAssignableFrom(type) || type.isEnum() || type.isArray() ? type.getName() : type.getSimpleName();
  }


  // ─── Sink Building ────────────────────────────────────────────────────────────

  /** Build a Sink from optional JSON spec, defaulting to ArraySink. */
  protected Sink buildSink(X x, Object sinkSpec) {
    if ( sinkSpec == null ) return new ArraySink();

    // Parse the sink JSON through FOAM's parser — it handles the 'class' property
    // to instantiate the correct Sink type (Count, GroupBy, etc.)
    FObject sink = jsonToFObject(x, asMap(sinkSpec));
    if ( sink instanceof Sink ) return (Sink) sink;

    throw new MCPError(-32602, "Invalid sink specification");
  }

  /** Format sink results depending on type. */
  protected Object formatSinkResult(X x, Sink sink, int skip, int limit) {
    Map<String,Object> response = new LinkedHashMap<>();

    if ( sink instanceof ArraySink ) {
      ArraySink as = (ArraySink) sink;
      List<Object> results = new ArrayList<>();
      for ( Object obj : as.getArray() ) {
        try {
          results.add(new RawJson(fObjectToJSON(x, (FObject) obj)));
        } catch ( Throwable t ) {
          Logger logger = (Logger) x.get("logger");
          logger.warning("MCPWebAgent", "serialization failed for", obj.getClass().getName(), t.getMessage());
        }
      }
      response.put("results", results);
      response.put("count",   results.size());
      response.put("skip",    skip);
      response.put("limit",   limit);
    } else {
      // For aggregation sinks (Count, GroupBy, etc.), serialize the whole sink
      response.put("result", new RawJson(fObjectToJSON(x, (FObject) sink)));
    }

    return response;
  }


  // ─── DAO Utilities ────────────────────────────────────────────────────────────

  protected DAO requireDAO(X x, String name) {
    CSpec cspec = (CSpec) ((DAO) x.get("AuthenticatedCSpecDAO")).inX(x)
      .where(AND(
        EQ(foam.core.boot.CSpec.SERVE, true),
        CONTAINS(foam.core.boot.CSpec.ID, "DAO")))
      .find(name);

    // First check that the DAO is served and that the user is authorized to access
    if ( cspec == null ) throw new MCPError(-32602, "DAO specification not found: " + name);

    try {
      Object svc = x.get(name);
      if ( svc instanceof DAO ) {
        // The inX() is required to downgrade from the system's to the logged-in users access level
        DAO dao = (DAO) svc;
        return dao.inX(x);
      }
    } catch ( Throwable t ) {
      // Flow through to MCPError below when failing to access the DAO.
    }
    throw new MCPError(-32602, "DAO service not found: " + name);
  }

  /** Parse an ID string using the DAO's primary key property. */
  protected Object parseId(DAO dao, Object id) {
    if ( id == null ) return null;
    PropertyInfo idProp = (PropertyInfo) dao.getOf().getAxiomByName("id");
    return idProp.fromString(String.valueOf(id));
  }

  /** Coerce a string ID to the type expected by the DAO's primary key. */
  protected Object coerceId(DAO dao, Object id) {
    if ( id == null ) return null;
    String s = String.valueOf(id);
    // TODO: Inspect dao.getOf()'s id property type for proper coercion
    try { return Long.parseLong(s); } catch ( NumberFormatException e ) {}
    return s;
  }


  // ─── JSON Serialization ───────────────────────────────────────────────────────

  /** Serialize an FObject to its JSON representation, including default values. */
  protected String fObjectToJSON(X x, FObject obj) {
    JSONFObjectFormatter fmt = newJSONFormatter(x);
    fmt.output(obj, null);
    return fmt.builder().toString();
  }

  /** Any value as JSON (an object, list, map, array, enum, date or plain value), filtered as fObjectToJSON. */
  protected String valueToJSON(X x, Object value) {
    JSONFObjectFormatter fmt = newJSONFormatter(x);
    fmt.output(value);
    return fmt.builder().toString();
  }

  protected JSONFObjectFormatter newJSONFormatter(X x) {
    JSONFObjectFormatter fmt = new JSONFObjectFormatter();
    fmt.setX(x);
    fmt.setOutputDefaultValues(true);
    fmt.setQuoteKeys(true);
    // Must be set before output(): the predicate is applied while properties are being written
    fmt.setPropertyPredicate(
      new AndPropertyPredicate(new PropertyPredicate[] {
          new NetworkPropertyPredicate(),
          new PermissionedPropertyPredicate()
        }));
    return fmt;
  }

  /** Parse JSON into an FObject via FOAM's JSONParser. */
  protected FObject jsonToFObject(X x, Map<String,Object> data) {
    String json = mapToJSONString(data);
    JSONParser parser = new JSONParser();
    parser.setX(x);
    return (FObject) parser.parseString(json);
  }


  // ─── JSON-RPC Helpers ─────────────────────────────────────────────────────────

  protected static Map<String,Object> tool(String name, String desc, Map<String,Object> schema) {
    return Map.of("name", name, "description", desc, "inputSchema", schema);
  }

  protected Map<String,Object> toolResult(Object content) {
    String text = (content instanceof String) ? (String) content : mapToJSONString(content);
    return Map.of("content", List.of(Map.of("type", "text", "text", text)));
  }



  // ─── I/O Utilities ────────────────────────────────────────────────────────────

  protected String readBody(HttpServletRequest req) throws IOException {
    StringBuilder sb = new StringBuilder();
    try ( BufferedReader reader = req.getReader() ) {
      char[] buf = new char[4096];
      int n;
      while ( (n = reader.read(buf)) != -1 ) sb.append(buf, 0, n);
    }
    return sb.toString();
  }

  protected String mapToJSONString(Object obj) {
    StringBuilder sb = new StringBuilder();
    writeJSON(sb, obj);
    return sb.toString();
  }

  @SuppressWarnings("unchecked")
  protected void writeJSON(StringBuilder sb, Object obj) {
    if      ( obj == null )             sb.append("null");
    else if ( obj instanceof RawJson )  sb.append(((RawJson) obj).json);
    else if ( obj instanceof Map )    { writeJSONMap(sb, (Map<String,Object>) obj); }
    else if ( obj instanceof List )   { writeJSONList(sb, (List<?>) obj); }
    else if ( obj instanceof String )   sb.append('"').append(escapeJSON((String) obj)).append('"');
    else if ( obj instanceof Boolean || obj instanceof Number ) sb.append(obj);
    else                                sb.append('"').append(escapeJSON(obj.toString())).append('"');
  }

  private void writeJSONMap(StringBuilder sb, Map<String,Object> map) {
    sb.append('{');
    boolean first = true;
    for ( Map.Entry<String,Object> e : map.entrySet() ) {
      if ( ! first ) sb.append(',');
      first = false;
      sb.append('"').append(escapeJSON(e.getKey())).append("\":");
      writeJSON(sb, e.getValue());
    }
    sb.append('}');
  }

  private void writeJSONList(StringBuilder sb, List<?> list) {
    sb.append('[');
    boolean first = true;
    for ( Object item : list ) {
      if ( ! first ) sb.append(',');
      first = false;
      writeJSON(sb, item);
    }
    sb.append(']');
  }

  protected String escapeJSON(String s) {
    return s.replace("\\", "\\\\").replace("\"", "\\\"")
            .replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t");
  }

  @SuppressWarnings("unchecked")
  protected Map<String,Object> asMap(Object obj) {
    return obj instanceof Map ? (Map<String,Object>) obj : Map.of();
  }

  protected String requireString(Map<String,Object> map, String key) {
    Object val = map.get(key);
    if ( val instanceof String s && ! s.isEmpty() ) return s;
    throw new MCPError(-32602, "Missing required parameter: " + key);
  }

  // ─── Error Type ───────────────────────────────────────────────────────────────

  static class MCPError extends RuntimeException {
    int code;
    MCPError(int code, String message) { super(message); this.code = code; }
  }

  static class RawJson {
    final String json;
    RawJson(String json) { this.json = json; }
  }
}

/*
  TODO:
    - pre-filter cSpecDAO to only list served DAOs
    - help text for properties should be available
    - enum values should be listed
    - return syntax errors for AQL

  Usage:
    Sample .claude.json configuration:

        "my-mcp-server": {
          "type": "http",
          "url": "http://localhost:8080/service/mcp",
          "headers": {
            "Authorization": "Bearer c1f1406e-bdee-4a2a-8697-56eef2cxxxxxlocalhost:8080"
          }
        }
*/
