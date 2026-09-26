'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { detect } = require('../../src/core');

const cases = [
  ['#3b82f6', 'color'],
  ['#fff', 'color'],
  ['rgb(59 130 246 / 0.5)', 'color'],
  ['hsl(217, 91%, 60%)', 'color'],
  ['{"id": 1, "name": "Ada"}', 'json'],
  ['[{"a":1},{"a":2}]', 'json'],
  ['<svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>', 'svg'],
  ['<?xml version="1.0"?>\n<!-- Generator: Figma -->\n<svg width="10"><rect/></svg>', 'svg'],
  ['<div class="card"><p>Hi</p></div>', 'html'],
  ['.btn { color: red; padding: 8px 16px; }', 'css'],
  ['display: flex;\nalign-items: center;', 'css'],
  ['name,age\nAda,36\nLinus,54', 'csv'],
  ['name\tage\nAda\t36', 'csv'],
  ['https://example.com/search?q=hello%20world&page=2', 'url'],
  ['aGVsbG8gd29ybGQsIHRoaXMgaXMgc2hpZnQ=', 'base64'],
  ['userProfileId', 'identifier'],
  ['user_profile_id', 'identifier'],
  ['Hello there, this is a sentence with punctuation.', 'text'],
];

for (const [input, type] of cases) {
  test(`detects ${type}: ${input.slice(0, 40).replace(/\n/g, '⏎')}`, () => {
    assert.equal(detect(input).type, type);
  });
}

test('detects a JWT', () => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: '42', exp: 2000000000 })).toString('base64url');
  assert.equal(detect(`${header}.${payload}.c2lnbmF0dXJl`).type, 'jwt');
});

test('returns null for empty input', () => {
  assert.equal(detect('   '), null);
  assert.equal(detect(undefined), null);
});

test('plain words are not mistaken for base64', () => {
  assert.notEqual(detect('abcdefghijklmnop').type, 'base64');
});

test('invalid JSON-looking text is not JSON', () => {
  assert.notEqual(detect('{ not: json }').type, 'json');
});
