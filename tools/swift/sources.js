/**
 * @license
 * Copyright 2026 The FOAM Authors. All Rights Reserved.
 * http://www.apache.org/licenses/LICENSE-2.0
 */

// The facts that are not in the app's models: the class of a served DAO's rows
// (from services.jrl), the colors (from the theme classes and the override
// rows), and the spaces (from the theme classes).
const fs = require('node:fs');
const path = require('node:path');

/**
 * Every services.jrl that a build of this folder can read, the app's before
 * foam3's.
 */
function serviceJournals(root) {
  const found = [];
  const walk = dir =>
    fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
      const file = path.join(dir, entry.name);
      if ( entry.isDirectory() ) walk(file);
      else if ( entry.name === 'services.jrl' ) found.push(file);
    });
  [ 'journals', 'src', 'foam3/src' ]
    .map(dir => path.join(root, dir))
    .filter(dir => fs.existsSync(dir))
    .forEach(walk);
  return found;
}

/**
 * The class of a served DAO's rows, from its CSpec's client: `"client":
 * {"of":"..."}`.
 */
function daoClass(root, name) {
  const row = new RegExp(`"name"\\s*:\\s*"${name}"[\\s\\S]*?\\n}\\)`);
  for ( const file of serviceJournals(root) ) {
    const found = row.exec(fs.readFileSync(file, 'utf8'));
    const of = found && /"client"[\s\S]*?"of"\s*:\s*"([^"]+)"/.exec(found[0]);
    if ( of ) return of[1];
  }
  throw new Error(
    `No CSpec named ${name} gives a class (client.of). In the app's config file write { name: '${name}', of: '<class id>' }.`
  );
}

/**
 * Reads '#rgb', '#rrggbb', 'rgba(r,g,b,a)' as [ r, g, b, a ], each 0 to 255;
 * null for anything else.
 */
function parseColor(text) {
  let m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if ( m ) {
    const hex = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
    return [ 0, 2, 4 ].map(i => parseInt(hex.slice(i, i + 2), 16)).concat(255);
  }
  m = /^rgba?\(([^)]+)\)$/.exec(text);
  if ( ! m ) return null;
  const [ r, g, b, a = '1' ] = m[1].split(',').map(part => part.trim());
  return [ +r, +g, +b, Math.round(+a * 255) ];
}

/**
 * A function name -> { name, light, dark } over the theme classes and the
 * journals of override rows.
 */
function colors(foam, root, { themes, tokenRows = [] }) {
  const tokens = new Map();
  const add = (name, light, dark) => {
    const before = tokens.get(name) || {};
    tokens.set(name, {
      light: light || before.light,
      dark: dark || before.dark
    });
  };
  themes.forEach(id =>
    foam.lookup(id).getAxiomsByClass(foam.u2.CSSToken).forEach(t => {
      if ( typeof t.value === 'string' ) {
        add(
          t.name,
          t.value,
          t.variants && t.variants.dark && t.variants.dark.value
        );
      }
    }));
  const rows = tokenRows
    .map(file => fs.readFileSync(path.join(root, file), 'utf8'))
    .join('\n');
  for ( const [ , json ] of rows.matchAll(/^p\((\{.*\})\)$/gm) ) {
    const row = JSON.parse(json);
    if ( ! row.theme ) {
      add(row.source, row.target, row.variants && row.variants.dark);
    }
  }
  const resolve = (name, mode, seen = []) => {
    const token = tokens.get(name),
          value = token && ( mode === 'dark' && token.dark || token.light );
    if ( ! value || seen.includes(name) ) {
      throw new Error(`The color ${name} has no value (${mode})`);
    }
    if ( value.startsWith('$') ) {
      return resolve(value.slice(1), mode, seen.concat(name));
    }
    const color = parseColor(value);
    if ( ! color ) {
      throw new Error(
        `The color ${name} is not a plain color (${mode}): ${value}`
      );
    }
    return color;
  };
  return name => ({
    name,
    light: resolve(name, 'light'),
    dark: resolve(name, 'dark')
  });
}

/**
 * The space-<step> tokens of the theme classes, in points: foam3's rem is 10
 * pixels.
 */
function spaces(foam, { themes = [] }) {
  const found = new Map();
  themes.forEach(id =>
    foam
      .lookup(id)
      .getAxiomsByClass(foam.u2.CSSToken)
      .filter(t => t.name.startsWith('space-'))
      .forEach(t => {
        const m = /^([\d.]+)(rem|px)?$/.exec(t.value);
        if ( ! m ) {
          throw new Error(
            `The space ${t.name} is not a plain length: ${t.value}`
          );
        }
        found.set(t.name, +( m[1] * ( m[2] === 'rem' ? 10 : 1 ) ).toFixed(2));
      }));
  return [ ...found ].map(([ name, points ]) => ({ name, points }));
}

module.exports = { daoClass, colors, parseColor, spaces };
