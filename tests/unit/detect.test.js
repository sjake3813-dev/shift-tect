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

// Detection runs on every copy in the main process, so it must stay linear on hostile input.
// (The old SVG regex took exponential time on a run of HTML comments: 25 comments ≈ 75 ms, 2 MB never finished.)
test('detection stays fast on adversarial input', () => {
  const inputs = {
    'run of comments, no svg': '<!-- a -->'.repeat(200_000),
    'unterminated comment': `<!--${'x'.repeat(2_000_000)}`,
    'run of xml declarations': '<?xml a ?>'.repeat(20_000),
    'unterminated xml declaration': `<?xml ${'x'.repeat(2_000_000)}`,
    'svg followed by huge trailing text': `<svg></svg>${' '.repeat(1_000_000)}x`,
    'nested html openers': '<div>'.repeat(200_000),
  };
  for (const [name, text] of Object.entries(inputs)) {
    const start = process.hrtime.bigint();
    detect(text);
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    assert.ok(ms < 500, `${name} took ${ms.toFixed(0)} ms`);
  }
});

test('svg detection survives a long comment preamble and still rejects lookalikes', () => {
  assert.equal(detect(`${'<!-- generated -->\n'.repeat(5000)}<svg><path d="M0 0"/></svg>`).type, 'svg');
  assert.equal(detect('<?xml version="1.0"?>\n<!-- Figma -->\n<!DOCTYPE svg>\n<svg><rect/></svg>').type, 'svg');
  assert.notEqual(detect('<!-- note --><p>hi</p><svg></svg>').type, 'svg', 'svg must be the root element');
  assert.notEqual(detect('<svg></svg> trailing junk').type, 'svg');
  assert.equal(detect('<div class="icon"><svg><path d="M0 0"/></svg></div>').type, 'html');
});
