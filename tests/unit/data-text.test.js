'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runTransform, transformsFor, primaryTransformFor } = require('../../src/core');
const data = require('../../src/core/data');

test('CSV → JSON with type coercion and quoted fields', () => {
  const out = JSON.parse(runTransform('csv.toJson', 'name,age,admin,bio\nAda,36,true,"Math, poetry"\nLinus,54,false,"Said ""hi"""'));
  assert.deepEqual(out, [
    { name: 'Ada', age: 36, admin: true, bio: 'Math, poetry' },
    { name: 'Linus', age: 54, admin: false, bio: 'Said "hi"' },
  ]);
});

test('TSV → Markdown table', () => {
  assert.equal(runTransform('csv.toMarkdown', 'a\tb\n1\t2|3'), '| a | b |\n| --- | --- |\n| 1 | 2\\|3 |');
});

test('JSON → CSV quotes where needed', () => {
  assert.equal(runTransform('json.toCsv', '[{"a":1,"b":"x,y"},{"a":2,"c":{"d":1}}]'), 'a,b,c\n1,"x,y",\n2,,"{""d"":1}"');
});

test('JWT decode shows claims as dates', () => {
  const h = Buffer.from('{"alg":"HS256"}').toString('base64url');
  const p = Buffer.from('{"sub":"42","exp":1700000000}').toString('base64url');
  const out = data.jwtDecode(`${h}.${p}.sig`, { now: 1700003600 * 1000 });
  assert.match(out, /"alg": "HS256"/);
  assert.match(out, /"sub": "42"/);
  assert.match(out, /\/\/ exp: 2023-11-14T22:13:20\.000Z \(expired 1h ago\)/);
});

test('URL helpers', () => {
  assert.equal(runTransform('url.decode', 'hello%20world%21'), 'hello world!');
  const parsed = JSON.parse(runTransform('url.toJson', 'https://x.io/p?a=1&b=2&a=3#top'));
  assert.deepEqual(parsed, { origin: 'https://x.io', pathname: '/p', params: { a: ['1', '3'], b: '2' }, hash: '#top' });
});

test('Base64 round trip', () => {
  assert.equal(runTransform('base64.decode', runTransform('text.toBase64', 'shift ✓')), 'shift ✓');
});

test('case conversions', () => {
  assert.equal(runTransform('case.camel', 'user_profile_id'), 'userProfileId');
  assert.equal(runTransform('case.pascal', 'user-profile-id'), 'UserProfileId');
  assert.equal(runTransform('case.snake', 'HTTPServerError'), 'http_server_error');
  assert.equal(runTransform('case.kebab', 'userProfileId'), 'user-profile-id');
  assert.equal(runTransform('case.constant', 'maxRetryCount'), 'MAX_RETRY_COUNT');
  assert.equal(runTransform('text.slugify', 'Crème Brûlée: A Guide!'), 'creme-brulee-a-guide');
  assert.equal(runTransform('case.camel', 'first_name\nlast_name'), 'firstName\nlastName');
});

test('image transforms', () => {
  const img = { dataUrl: 'data:image/png;base64,AAAA', width: 10, height: 20 };
  assert.equal(runTransform('image.toImgTag', img), '<img src="data:image/png;base64,AAAA" width="10" height="20" alt="" />');
});

test('registry: every type has transforms, primaries are type-specific', () => {
  for (const type of ['json', 'svg', 'html', 'color', 'css', 'csv', 'jwt', 'url', 'base64', 'identifier', 'image']) {
    assert.ok(transformsFor(type).length > 0, type);
    assert.ok(primaryTransformFor(type), `primary for ${type}`);
  }
  assert.equal(primaryTransformFor('text'), null);
  const jsonList = transformsFor('json').map((t) => t.id);
  assert.equal(jsonList[0], 'json.toTypeScript');
  assert.equal(jsonList.at(-1), 'text.toBase64');
});
