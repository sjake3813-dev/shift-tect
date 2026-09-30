#!/usr/bin/env node
'use strict';

/**
 * Shift license-key tool (run by the seller, never shipped in the app).
 *
 *   node scripts/license.js init [dir]          create the signing keypair (default ~/.shift-license)
 *   node scripts/license.js issue <email>       print a license key for a buyer
 *   node scripts/license.js verify <key>        check a key against the app's public key
 *
 * Options: --private <path>  private key file (default ~/.shift-license/private.pem)
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { signKey, verifyKey } = require('../src/main/license');

const DEFAULT_DIR = path.join(os.homedir(), '.shift-license');
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : null;
};
const privatePath = flag('private');
const [cmd, arg] = args;

function readPrivate() {
  const file = privatePath || path.join(DEFAULT_DIR, 'private.pem');
  if (!fs.existsSync(file)) {
    console.error(`No private key at ${file}. Run "node scripts/license.js init" first.`);
    process.exit(1);
  }
  return fs.readFileSync(file, 'utf8');
}

if (cmd === 'init') {
  const dir = path.resolve(arg || DEFAULT_DIR);
  const file = path.join(dir, 'private.pem');
  if (fs.existsSync(file)) {
    console.error(`Refusing to overwrite the existing private key at ${file}.`);
    process.exit(1);
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  console.log(`Private key written to ${file} (keep it secret and back it up; without it you cannot issue keys).`);
  console.log('\nPublic key (paste into src/main/license-public-key.js):\n');
  console.log(publicKey.export({ type: 'spki', format: 'pem' }));
} else if (cmd === 'issue') {
  if (!arg || !arg.includes('@')) {
    console.error('Usage: node scripts/license.js issue <buyer-email>');
    process.exit(1);
  }
  console.log(signKey({ email: arg }, readPrivate()));
} else if (cmd === 'verify') {
  const result = verifyKey(arg, require('../src/main/license-public-key'));
  console.log(result.valid ? `Valid. Licensed to ${result.email} (issued ${result.issued}).` : `Invalid: ${result.reason}`);
  process.exit(result.valid ? 0 : 1);
} else {
  console.error('Usage: node scripts/license.js <init|issue|verify> …');
  process.exit(1);
}
