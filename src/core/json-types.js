'use strict';

// Shape model: { k: 'string'|'number'|'boolean'|'null'|'unknown' }
//              { k: 'array', item }
//              { k: 'object', fields: [{ key, type, optional }] }
//              { k: 'union', types: [...] }

function infer(value) {
  if (value === null) return { k: 'null' };
  if (Array.isArray(value)) return { k: 'array', item: value.map(infer).reduce(merge, { k: 'unknown' }) };
  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return { k: t };
  if (t === 'object') {
    return { k: 'object', fields: Object.keys(value).map((key) => ({ key, type: infer(value[key]), optional: false })) };
  }
  return { k: 'unknown' };
}

const members = (t) => (t.k === 'union' ? t.types : [t]);

function mergeSame(a, b) {
  if (a.k === 'array') return { k: 'array', item: merge(a.item, b.item) };
  if (a.k !== 'object') return a;
  const byKey = new Map(a.fields.map((f) => [f.key, { ...f }]));
  const bKeys = new Set(b.fields.map((f) => f.key));
  for (const f of b.fields) {
    const existing = byKey.get(f.key);
    if (existing) {
      existing.type = merge(existing.type, f.type);
      existing.optional = existing.optional || f.optional;
    } else {
      byKey.set(f.key, { ...f, optional: true });
    }
  }
  for (const f of byKey.values()) if (!bKeys.has(f.key)) f.optional = true;
  return { k: 'object', fields: [...byKey.values()] };
}

function merge(a, b) {
  const out = members(a).filter((m) => m.k !== 'unknown');
  for (const m of members(b)) {
    if (m.k === 'unknown') continue;
    const i = out.findIndex((x) => x.k === m.k);
    if (i >= 0) out[i] = mergeSame(out[i], m);
    else out.push(m);
  }
  if (out.length === 0) return { k: 'unknown' };
  return out.length === 1 ? out[0] : { k: 'union', types: out };
}

function pascal(s) {
  const words = String(s)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const out = words.map((w) => w[0].toUpperCase() + w.slice(1)).join('');
  if (!out) return 'Item';
  return /^[0-9]/.test(out) ? `_${out}` : out;
}

function singular(s) {
  if (/ies$/i.test(s)) return s.slice(0, -3) + 'y';
  if (/(ss|x|ch|sh)es$/i.test(s)) return s.slice(0, -2);
  if (/[^s]s$/i.test(s)) return s.slice(0, -1);
  return s + 'Item';
}

const isIdent = (k) => /^[A-Za-z_$][\w$]*$/.test(k);
const propKey = (k) => (isIdent(k) ? k : JSON.stringify(k));

function parseJsonInput(input) {
  const value = typeof input === 'string' ? JSON.parse(input) : input;
  if (value === null || typeof value !== 'object') throw new Error('Expected a JSON object or array');
  return value;
}

/** JSON → TypeScript interfaces. */
function jsonToTypeScript(input, { rootName = 'Root' } = {}) {
  const root = infer(parseJsonInput(input));
  const decls = [];
  const used = new Set([rootName]);

  const uniqueName = (base) => {
    let name = base, n = 2;
    while (used.has(name)) name = `${base}${n++}`;
    used.add(name);
    return name;
  };

  function expr(t, hint, fixedName) {
    switch (t.k) {
      case 'array': {
        const inner = expr(t.item, singular(hint));
        return t.item.k === 'union' ? `(${inner})[]` : `${inner}[]`;
      }
      case 'union':
        return t.types.map((m) => expr(m, hint)).join(' | ');
      case 'object': {
        const name = fixedName || uniqueName(pascal(hint));
        const slot = decls.length;
        decls.push(null);
        const body = t.fields
          .map((f) => `  ${propKey(f.key)}${f.optional ? '?' : ''}: ${expr(f.type, f.key)};`)
          .join('\n');
        decls[slot] = `export interface ${name} {\n${body}${body ? '\n' : ''}}`;
        return name;
      }
      default:
        return t.k;
    }
  }

  if (root.k === 'object') {
    expr(root, rootName, rootName);
  } else {
    const e = expr(root.item, `${rootName}Item`);
    const inner = root.item.k === 'union' ? `(${e})[]` : `${e}[]`;
    decls.unshift(`export type ${rootName} = ${inner};`);
  }
  return decls.join('\n\n') + '\n';
}

/** JSON → Zod schema + inferred type. */
function jsonToZod(input, { rootName = 'Root' } = {}) {
  const root = infer(parseJsonInput(input));
  const schemaName = rootName[0].toLowerCase() + rootName.slice(1) + 'Schema';

  function expr(t, depth) {
    const pad = '  '.repeat(depth);
    switch (t.k) {
      case 'string': case 'number': case 'boolean': case 'null': case 'unknown':
        return `z.${t.k}()`;
      case 'array':
        return `z.array(${expr(t.item, depth)})`;
      case 'union': {
        const nonNull = t.types.filter((m) => m.k !== 'null');
        const hasNull = nonNull.length !== t.types.length;
        const base = nonNull.length === 1
          ? expr(nonNull[0], depth)
          : `z.union([${nonNull.map((m) => expr(m, depth)).join(', ')}])`;
        return hasNull ? `${base}.nullable()` : base;
      }
      case 'object': {
        if (!t.fields.length) return 'z.object({})';
        const lines = t.fields.map(
          (f) => `${pad}  ${propKey(f.key)}: ${expr(f.type, depth + 1)}${f.optional ? '.optional()' : ''},`,
        );
        return `z.object({\n${lines.join('\n')}\n${pad}})`;
      }
      default:
        return 'z.unknown()';
    }
  }

  return [
    "import { z } from 'zod';",
    '',
    `export const ${schemaName} = ${expr(root, 0)};`,
    '',
    `export type ${rootName} = z.infer<typeof ${schemaName}>;`,
    '',
  ].join('\n');
}

module.exports = { infer, jsonToTypeScript, jsonToZod, pascal };
