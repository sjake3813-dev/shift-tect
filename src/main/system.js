'use strict';

const { execFile } = require('child_process');

function run(cmd, args, timeout = 2000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) => {
      if (err) reject(Object.assign(err, { stderr }));
      else resolve(stdout);
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Frontmost app via LaunchServices. Needs no Accessibility/Automation permission.
 * @returns {Promise<{name: string|null, bundleId: string|null}>}
 */
async function frontmostApp() {
  try {
    const asn = (await run('lsappinfo', ['front'])).trim();
    if (!asn) return { name: null, bundleId: null };
    const [nameOut, idOut] = await Promise.all([
      run('lsappinfo', ['info', '-only', 'name', asn]),
      run('lsappinfo', ['info', '-only', 'bundleid', asn]),
    ]);
    const pick = (s) => (s.match(/=\s*"([^"]*)"/) || [])[1] || null;
    return { name: pick(nameOut), bundleId: pick(idOut) };
  } catch {
    return { name: null, bundleId: null };
  }
}

/** Send ⌘+key to the frontmost app through System Events (requires Accessibility). */
async function commandKey(key) {
  await run('osascript', ['-e', `tell application "System Events" to keystroke "${key}" using {command down}`]);
}

/** Bring an app back to the front without Apple Events permission prompts. */
async function activateApp(bundleId) {
  if (!bundleId) return;
  try {
    await run('open', ['-b', bundleId]);
  } catch {
    // app may have quit; nothing to restore
  }
}

module.exports = { frontmostApp, commandKey, activateApp, sleep };
