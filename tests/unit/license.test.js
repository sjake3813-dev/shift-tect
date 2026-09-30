'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { LicenseManager, signKey, verifyKey, TRIAL_DAYS } = require('../../src/main/license');

const DAY = 86_400_000;
const pair = () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return { pub: publicKey.export({ type: 'spki', format: 'pem' }), priv: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'shift-license-'));

function manager(dir, keys, clock) {
  return new LicenseManager(dir, { publicKey: keys.pub, now: () => clock.t });
}

// ---------- keys ----------

test('a signed key verifies and carries the buyer email', () => {
  const k = pair();
  const key = signKey({ email: 'ada@example.com', issued: '2026-10-01' }, k.priv);
  assert.match(key, /^SHIFT-[\w-]+\.[\w-]+$/);
  assert.deepEqual(verifyKey(key, k.pub), { valid: true, email: 'ada@example.com', issued: '2026-10-01', plan: 'personal' });
});

test('keys tolerate pasted whitespace and line breaks', () => {
  const k = pair();
  const key = signKey({ email: 'a@b.co' }, k.priv);
  const wrapped = ` ${key.slice(0, 30)}\n${key.slice(30)} `;
  assert.equal(verifyKey(wrapped, k.pub).valid, true);
});

test('tampered, foreign-signed and malformed keys are rejected', () => {
  const k = pair();
  const other = pair();
  const key = signKey({ email: 'a@b.co' }, k.priv);
  const [payload, sig] = key.slice(6).split('.');
  const forged = `SHIFT-${Buffer.from(JSON.stringify({ v: 1, e: 'thief@x.io', t: '2026-01-01' })).toString('base64url')}.${sig}`;

  assert.equal(verifyKey(forged, k.pub).valid, false, 'edited payload');
  assert.equal(verifyKey(key, other.pub).valid, false, 'signed by a different key');
  assert.equal(verifyKey(`SHIFT-${payload}`, k.pub).valid, false, 'missing signature');
  assert.equal(verifyKey('hello', k.pub).valid, false, 'no prefix');
  assert.equal(verifyKey('', k.pub).valid, false, 'empty');
  assert.equal(verifyKey(null, k.pub).valid, false, 'null');
});

// ---------- trial ----------

test('trial starts on first check and counts down', () => {
  const clock = { t: Date.UTC(2026, 9, 1) };
  const m = manager(tmp(), pair(), clock);
  assert.deepEqual([m.status().state, m.status().daysLeft], ['trial', TRIAL_DAYS]);

  clock.t += 5 * DAY;
  assert.equal(m.status().daysLeft, TRIAL_DAYS - 5);

  clock.t += 8 * DAY + DAY / 2;
  assert.deepEqual([m.status().state, m.status().daysLeft], ['trial', 1]);

  clock.t += DAY;
  assert.equal(m.status().state, 'expired');
  assert.equal(m.active, false);
});

test('trial start survives a restart', () => {
  const dir = tmp();
  const keys = pair();
  const clock = { t: Date.UTC(2026, 9, 1) };
  manager(dir, keys, clock).status();

  clock.t += 10 * DAY;
  assert.equal(manager(dir, keys, clock).status().daysLeft, 4);
});

test('winding the clock back does not extend an expired trial', () => {
  const dir = tmp();
  const keys = pair();
  const clock = { t: Date.UTC(2026, 9, 1) };
  manager(dir, keys, clock).status();

  clock.t += 20 * DAY;
  assert.equal(manager(dir, keys, clock).status().state, 'expired');

  clock.t = Date.UTC(2026, 9, 2); // user sets the date back
  assert.equal(manager(dir, keys, clock).status().state, 'expired');
});

// ---------- activation ----------

test('activating a valid key unlocks an expired trial and persists', () => {
  const dir = tmp();
  const keys = pair();
  const clock = { t: Date.UTC(2026, 9, 1) };
  const m = manager(dir, keys, clock);
  m.status();
  clock.t += 30 * DAY;
  assert.equal(m.status().state, 'expired');

  assert.deepEqual(m.activate(signKey({ email: 'ada@example.com' }, keys.priv)), { ok: true, email: 'ada@example.com' });
  assert.deepEqual([m.status().state, m.status().email], ['licensed', 'ada@example.com']);
  assert.equal(manager(dir, keys, clock).status().state, 'licensed');
});

test('an invalid key is refused and leaves the trial untouched', () => {
  const clock = { t: Date.UTC(2026, 9, 1) };
  const m = manager(tmp(), pair(), clock);
  const res = m.activate('SHIFT-nope.nope');
  assert.equal(res.ok, false);
  assert.ok(res.error);
  assert.equal(m.status().state, 'trial');
});

test('a hand-edited license file with a forged key does not unlock', () => {
  const dir = tmp();
  const keys = pair();
  const clock = { t: Date.UTC(2026, 9, 1) };
  const m = manager(dir, keys, clock);
  m.status();
  const file = path.join(dir, 'shift-license.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, JSON.stringify({ ...data, key: signKey({ email: 'x@y.z' }, pair().priv) }));

  clock.t += 30 * DAY;
  assert.equal(manager(dir, keys, clock).status().state, 'expired');
});

test('deactivating returns to the trial clock', () => {
  const keys = pair();
  const clock = { t: Date.UTC(2026, 9, 1) };
  const m = manager(tmp(), keys, clock);
  m.status();
  clock.t += 30 * DAY;
  m.activate(signKey({ email: 'a@b.co' }, keys.priv));
  m.deactivate();
  assert.equal(m.status().state, 'expired');
});

test('the shipped public key verifies keys from scripts/license.js format', () => {
  const shipped = require('../../src/main/license-public-key');
  assert.equal(verifyKey('SHIFT-e30.AAAA', shipped).valid, false);
  assert.match(shipped, /BEGIN PUBLIC KEY/);
});
