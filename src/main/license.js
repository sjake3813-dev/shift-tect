'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TRIAL_DAYS = 14;
const DAY_MS = 86_400_000;
const KEY_PREFIX = 'SHIFT-';

const b64u = (buf) => Buffer.from(buf).toString('base64url');

/**
 * License keys are Ed25519-signed payloads, verified offline against the public key baked into the app:
 *   SHIFT-<base64url payload JSON>.<base64url signature>
 * No license server is needed, and any storefront can deliver the key (see docs/guides/LICENSING.md).
 */
function signKey({ email, issued = new Date().toISOString().slice(0, 10), plan = 'personal' }, privateKeyPem) {
  const payload = Buffer.from(JSON.stringify({ v: 1, e: email, t: issued, p: plan }));
  const sig = crypto.sign(null, payload, crypto.createPrivateKey(privateKeyPem));
  return `${KEY_PREFIX}${b64u(payload)}.${b64u(sig)}`;
}

/** @returns {{valid: true, email: string, issued: string, plan: string} | {valid: false, reason: string}} */
function verifyKey(key, publicKeyPem) {
  const clean = String(key || '').replace(/\s+/g, '');
  if (!clean.startsWith(KEY_PREFIX)) return { valid: false, reason: 'That doesn’t look like a Shift Tect license key.' };
  const [payloadPart, sigPart, ...extra] = clean.slice(KEY_PREFIX.length).split('.');
  if (!payloadPart || !sigPart || extra.length) return { valid: false, reason: 'That license key is incomplete. Copy the whole key.' };
  try {
    const payload = Buffer.from(payloadPart, 'base64url');
    const ok = crypto.verify(null, payload, crypto.createPublicKey(publicKeyPem), Buffer.from(sigPart, 'base64url'));
    if (!ok) return { valid: false, reason: 'That license key isn’t valid.' };
    const data = JSON.parse(payload.toString('utf8'));
    if (data.v !== 1 || typeof data.e !== 'string') return { valid: false, reason: 'That license key isn’t valid.' };
    return { valid: true, email: data.e, issued: data.t || null, plan: data.p || 'personal' };
  } catch {
    return { valid: false, reason: 'That license key isn’t valid.' };
  }
}

/**
 * 14-day trial + license state, persisted in userData/shift-license.json.
 * The clock is clamped to the latest time ever seen, so winding the system date back doesn't extend the trial.
 */
class LicenseManager {
  constructor(dir, { publicKey, now = () => Date.now(), trialDays = TRIAL_DAYS } = {}) {
    this.file = path.join(dir, 'shift-license.json');
    this.publicKey = publicKey;
    this.clock = now;
    this.trialDays = trialDays;
    this.data = this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return { trialStartedAt: Number(raw.trialStartedAt) || null, lastSeen: Number(raw.lastSeen) || 0, key: raw.key || null };
    } catch {
      return { trialStartedAt: null, lastSeen: 0, key: null };
    }
  }

  save() {
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }

  /** @returns {{state: 'trial'|'licensed'|'expired', daysLeft: number, trialEndsAt: number, email: string|null}} */
  status() {
    const before = JSON.stringify(this.data);
    const now = Math.max(this.clock(), this.data.lastSeen);
    this.data.lastSeen = now;
    if (!this.data.trialStartedAt) this.data.trialStartedAt = now;
    if (JSON.stringify(this.data) !== before) this.save();

    const trialEndsAt = this.data.trialStartedAt + this.trialDays * DAY_MS;
    if (this.data.key) {
      const check = verifyKey(this.data.key, this.publicKey);
      if (check.valid) return { state: 'licensed', daysLeft: 0, trialEndsAt, email: check.email };
    }
    const msLeft = trialEndsAt - now;
    return msLeft > 0
      ? { state: 'trial', daysLeft: Math.ceil(msLeft / DAY_MS), trialEndsAt, email: null }
      : { state: 'expired', daysLeft: 0, trialEndsAt, email: null };
  }

  get active() {
    return this.status().state !== 'expired';
  }

  activate(key) {
    const check = verifyKey(key, this.publicKey);
    if (!check.valid) return { ok: false, error: check.reason };
    this.data.key = String(key).replace(/\s+/g, '');
    this.save();
    return { ok: true, email: check.email };
  }

  deactivate() {
    this.data.key = null;
    this.save();
  }
}

module.exports = { LicenseManager, signKey, verifyKey, TRIAL_DAYS, KEY_PREFIX };
