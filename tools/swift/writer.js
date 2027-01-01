/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// Writes one FOAM class, enum or service as Swift.
const { swiftName, swiftTypeOf } = require('./refinements');
const { named, constantOf, travels } = require('./names');
const {
  shownAs,
  warnOfProperties,
  writeSections,
  writeRelationships,
  columnsOf,
  writeSummary
} = require('./axioms');

/**
 * The first sentence of a documentation, as a Swift comment. The period of
 * "e.g." or "i.e." does not end a sentence.
 */
function doc(documentation, indent = '') {
  const text = String(documentation || '').replace(/\s+/g, ' ').trim();
  if ( ! text ) return '';
  const end = text.search(/(?<!\b(?:e\.g|i\.e))\.(\s|$)/i);
  return `${indent}/// ${end < 0 ? text : text.slice(0, end + 1)}\n`;
}

/**
 * The methods with a Swift body, each with the arguments, type and
 * documentation of the model's own method: a refinement that adds the body
 * replaces that method. hasOwnProperty: foam3's relationship methods work a
 * body out for its old generator.
 */
function methodsOf(foam, cls) {
  const declared = cls.model_.axioms_.filter(a =>
    foam.lang.AbstractMethod.isInstance(a));
  return cls.getAxiomsByClass(foam.lang.AbstractMethod)
    .filter(m => m.hasOwnProperty('swiftCode'))
    .map(m => {
      const own = declared.find(d => d.name === m.name);
      return own && own !== m ? own.createChildMethod_(m) : m;
    });
}

/**
 * `_ currentVersionId: String` for a method's own body: called as in FOAM, by
 * place.
 */
function writeMethod(foam, method) {
  const args = ( method.args || [] )
    .map(a => `_ ${named(a.name)}: ${swiftTypeOf(a.type)}`)
    .join(', ');
  const isStatic = foam.lang.Static.isInstance(method);
  const body = method.swiftCode
    .trim()
    .split('\n')
    .map(line => '    ' + line.replace(/^ {8}/, ''))
    .join('\n');
  return `${doc(method.documentation, '  ')}  public ${isStatic ? 'static ' : ''}func ${named(method.name)}(${args}) -> ${swiftTypeOf(method.type)} {\n${body}\n  }\n`;
}

/** What a new row starts with: the `value` of the property. */
function valueOf(p, functions) {
  if ( p.swiftValue !== null ) return p.swiftValue;
  functions.leaveOut(
    `${p.name}.value`,
    'the maker cannot write it in Swift. A new row starts without it'
  );
  return p.swiftEmpty;
}

function writeClass(foam, cls, { instances, functions, daos }) {
  const name = swiftName(cls.id), properties = functions.properties;
  const hasId = properties.some(p => p.name === 'id');
  warnOfProperties(foam, functions);
  // with its type, because a function of a property names that property again
  const constants = properties.map(p =>
    `  public static let ${constantOf(foam, p)}: Property<${p.swiftType}> = Property("${p.name}", ${p.shortName ? `shortName: "${p.shortName}", ` : ''}of: classInfo, value: ${valueOf(p, functions)}${shownAs(foam, p, functions)})`);
  const accessors = properties.map(p => {
    const constant = 'Self.' + constantOf(foam, p);
    return `${doc(p.documentation, '  ')}  public var ${named(p.name)}: ${p.swiftType} { get { self[${constant}] }${travels(p) ? ` set { self[${constant}] = newValue }` : ''} }`;
  });
  const sections = writeSections(foam, cls, functions),
        columns = columnsOf(foam, cls, functions),
        relationships = writeRelationships(foam, cls, functions, daos);
  const list = found => `[${found.map(p => constantOf(foam, p)).join(', ')}]`;
  const label = cls.model_.label || name, plural = cls.model_.plural;
  return `${doc(cls.model_.documentation)}public struct ${name}: FObject${hasId ? ', Identifiable' : ''} {
  public static let classInfo = ClassInfo(id: "${cls.id}", label: ${JSON.stringify(label)}, ${plural && plural !== label + 's' ? `plural: ${JSON.stringify(plural)}, ` : ''}${cls.model_.abstract ? 'isAbstract: true, ' : ''}instances: [${instances.map(id => `"${id}"`).join(', ')}])

${constants.join('\n')}

  public static let properties: [any PropertyInfo] = ${list(properties)}
  public static let sections: [SectionAxiom<${name}>] = [
${sections.join(',\n')}
  ]
${relationships.length ? `  public static let relationships: [Relationship<${name}>] = [\n${relationships.join(',\n')}\n  ]\n` : ''}  public static let tableColumns: [any PropertyInfo] = ${list(columns.table)}
  public static let searchColumns: [any PropertyInfo] = ${list(columns.search)}

  public var instance_: Instance
  public init(instance_: Instance) { self.instance_ = instance_ }

${accessors.join('\n')}
${methodsOf(foam, cls).map(m => '\n' + writeMethod(foam, m)).join('')}${writeSummary(foam, cls, functions)}}
`;
}

/**
 * A foam.ENUM: its values, their labels, and the plain properties that it adds
 * itself.
 */
function writeEnum(foam, cls) {
  const values = cls.VALUES;
  const table = (property, type, write) =>
    `  public var ${named(property)}: ${type} {
    switch self {
${values.map(v => `    case .${v.name}: ${write(v[property])}`).join('\n')}
    }
  }`;
  const own = cls.getAxiomsByClass(foam.lang.Property)
    .filter(p =>
      cls.hasOwnAxiom(p.name) &&
      p.name !== 'label' &&
      ['String', 'Bool', 'Int'].includes(p.swiftType));
  return `${doc(cls.model_.documentation)}public enum ${swiftName(cls.id)}: Int, FoamEnum {
${values.map(v => `  case ${named(v.name)} = ${v.ordinal}`).join('\n')}

  public static let id = "${cls.id}"
${[ table('label', 'String', JSON.stringify), ...own.map(p => table(p.name, p.swiftType, JSON.stringify)) ].join('\n')}
}
`;
}

/**
 * The client of a served foam.INTERFACE. The context, its first argument, is
 * filled in by the server.
 */
function writeService(foam, iface, { name, methods, reads = [] }) {
  const calls = iface.getAxiomsByClass(foam.lang.AbstractMethod)
    .filter(m =>
      m.args &&
      m.args[0] &&
      m.args[0].type === 'Context' &&
      ( ! methods || methods.includes(m.name) ))
    .map(m => {
      const args = m.args.slice(1), answer = swiftTypeOf(m.type);
      const call =
        `call("${m.name}", [${args.map(a => named(a.name) + '.json').join(', ')}], isRead: ${reads.includes(m.name)})`;
      const [ shown, body ] =
        answer === 'Void' ?
          [ '', `let _: JSON? = try await ${call}` ] :
          answer.startsWith('[') ?
            [ ' -> ' + answer, `try await ${call} ?? []` ] :
            [ ` -> ${answer}?`, `try await ${call}` ];
      return `${doc(m.documentation, '  ')}  public func ${named(m.name)}(${args.map(a => `${named(a.name)}: ${swiftTypeOf(a.type)}`).join(', ')}) async throws${shown} {\n    ${body}\n  }`;
    });
  return `${doc(iface.model_.documentation)}public struct ${swiftName(iface.id)}: ServiceClient {
  public static let name = "${name}"
  public let box: any Box
  public init(box: any Box) { self.box = box }

${calls.join('\n\n')}
}
`;
}

/**
 * The names of the served DAOs and services on a Context, and the class of each
 * DAO's rows, for a screen that has only the daoKey.
 */
function writeContext(daos, services) {
  return `extension Context {
  public static let served: [String: any FObject.Type] = [
${daos.map(d => `    "${d.name}": ${swiftName(d.of)}.self,`).join('\n')}
  ]

${daos.map(d => `  public var ${d.name}: any DAO<${swiftName(d.of)}> { dao("${d.name}") }`).join('\n')}
${services.map(s => `  public var ${s.name}: ${swiftName(s.of)} { ${swiftName(s.of)}(box: box) }`).join('\n')}
}
`;
}

/** Colors of the design system, as 0xRRGGBBAA for light and dark. */
function writeTokens(tokens) {
  const hex = c =>
    '0x' +
    c.map(part => part.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `/// A color of the design system (foam3's cssTokens and the CSSTokenOverride rows), as 0xRRGGBBAA.
public struct ColorToken: Hashable, Sendable {
  public let light: UInt32
  public let dark: UInt32

${tokens.map(t => `  public static let ${named(t.name)} = ColorToken(light: ${hex(t.light)}, dark: ${hex(t.dark)})`).join('\n')}
}
`;
}

/**
 * The steps of space of the design system: `space-1` is `.space1`, `space-0_5`
 * is `.space0_5`.
 */
function writeSpaces(spaces) {
  const nameOf = name => name.replace(/-(\w)/, (_, first) =>
    first.toUpperCase());
  return `/// The space between and around things (foam3's space tokens), in points.
extension CGFloat {
${spaces.map(s => `  public static let ${nameOf(s.name)}: CGFloat = ${s.points}`).join('\n')}
}
`;
}

module.exports = {
  writeSpaces,
  writeClass,
  writeEnum,
  writeService,
  writeContext,
  writeTokens
};
