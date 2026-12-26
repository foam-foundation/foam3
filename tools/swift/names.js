/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// How a FOAM name is written in Swift, and which properties travel.
const KEYWORDS = new Set([
  'Any', 'Self', 'Type', 'as', 'associatedtype', 'break', 'case', 'catch',
  'class', 'continue', 'default', 'defer', 'deinit', 'do', 'else', 'enum',
  'extension', 'fallthrough', 'false', 'fileprivate', 'for', 'func',
  'guard', 'if', 'import', 'in', 'init', 'inout', 'internal', 'is', 'let',
  'nil', 'operator', 'precedencegroup', 'private', 'protocol', 'public',
  'repeat', 'rethrows', 'return', 'self', 'static', 'struct', 'subscript',
  'super', 'switch', 'throw', 'throws', 'true', 'try', 'typealias', 'var',
  'where', 'while'
]);
const named = name => KEYWORDS.has(name) ? '`' + name + '`' : name;

/**
 * `versionId` -> VERSION_ID, as in foam3. Swift's Identifiable takes the name
 * ID for a type, so the constant for `id` is `ID_`.
 */
const constantOf = (foam, p) =>
  p.name === 'id' ? 'ID_' : foam.String.constantize(p.name);

/**
 * Whether the server sends it. What does not travel is worked out on one side
 * only.
 */
const travels = p => ! p.transient && ! p.networkTransient;

module.exports = { named, constantOf, travels };
