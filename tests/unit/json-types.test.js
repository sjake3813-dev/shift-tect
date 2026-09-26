'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runTransform } = require('../../src/core');

test('object → interfaces with nested types', () => {
  const out = runTransform('json.toTypeScript', JSON.stringify({
    id: 1,
    name: 'Ada',
    active: true,
    manager: null,
    address: { city: 'London', 'postal-code': 'N1' },
    tags: ['a', 'b'],
  }));
  assert.equal(out, [
    'export interface Root {',
    '  id: number;',
    '  name: string;',
    '  active: boolean;',
    '  manager: null;',
    '  address: Address;',
    '  tags: string[];',
    '}',
    '',
    'export interface Address {',
    '  city: string;',
    '  "postal-code": string;',
    '}',
    '',
  ].join('\n'));
});

test('array elements merge into one interface with optional keys', () => {
  const out = runTransform('json.toTypeScript', JSON.stringify({
    users: [{ id: 1, email: 'a@x.io' }, { id: 2, nickname: 'b' }],
  }));
  assert.match(out, /users: User\[\];/);
  assert.match(out, /export interface User \{\n {2}id: number;\n {2}email\?: string;\n {2}nickname\?: string;\n\}/);
});

test('mixed arrays become union element types', () => {
  const out = runTransform('json.toTypeScript', '{"values":[1,"two",null]}');
  assert.match(out, /values: \(number \| string \| null\)\[\];/);
});

test('root array becomes a type alias', () => {
  const out = runTransform('json.toTypeScript', '[{"a":1}]');
  assert.match(out, /^export type Root = RootItem\[\];/);
  assert.match(out, /export interface RootItem \{\n {2}a: number;\n\}/);
});

test('empty arrays are unknown[]', () => {
  assert.match(runTransform('json.toTypeScript', '{"items":[]}'), /items: unknown\[\];/);
});

test('zod schema with nullable and optional fields', () => {
  const out = runTransform('json.toZod', JSON.stringify([{ id: 1, note: null }, { id: 2, note: 'x', extra: true }]));
  assert.match(out, /import \{ z \} from 'zod';/);
  assert.match(out, /export const rootSchema = z\.array\(z\.object\(\{/);
  assert.match(out, /note: z\.string\(\)\.nullable\(\),/);
  assert.match(out, /extra: z\.boolean\(\)\.optional\(\),/);
  assert.match(out, /export type Root = z\.infer<typeof rootSchema>;/);
});

test('pretty and minify', () => {
  assert.equal(runTransform('json.minify', '{ "a": [1, 2] }'), '{"a":[1,2]}');
  assert.equal(runTransform('json.pretty', '{"a":1}'), '{\n  "a": 1\n}');
});
