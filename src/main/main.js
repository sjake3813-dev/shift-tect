'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  app, BrowserWindow, Tray, Menu, clipboard, globalShortcut, ipcMain, nativeImage,
  systemPreferences, Notification, shell,
} = require('electron');

const core = require('../core');
const { Store } = require('./store');
const { ClipboardWatcher } = require('./clipboard-watcher');
const { InlineEngine, imageInput } = require('./inline');
const { frontmostApp, activateApp, sleep } = require('./system');
const { LicenseManager } = require('./license');
const product = require('./product');
const windows = require('./windows');

const DEMO = process.env.SHIFT_DEMO === '1';
const CAPTURE_DIR = process.env.SHIFT_CAPTURE;

if (DEMO) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'shift-demo-')));
if (!app.requestSingleInstanceLock()) app.quit();

let store, watcher, inline, tray, license;
let appWin, palette, radial, hud;
let hotkeyErrors = {};
let busy = false;
let quitting = false;
let paletteSession = null;
let radialTarget = null;
let hudTimer = null;

const settings = () => store.data.settings;
const isMac = process.platform === 'darwin';
const hasAccessibility = () => (isMac ? systemPreferences.isTrustedAccessibilityClient(false) : true);

// ---------------------------------------------------------------- license

/** Demo and screenshot runs are always fully unlocked. */
const licenseStatus = () => (DEMO ? { state: 'licensed', daysLeft: 0, trialEndsAt: 0, email: 'demo' } : license.status());

/** Gate for paid features. Returns true when the action may run; otherwise nudges the user to the License screen. */
function ensureLicensed() {
  if (licenseStatus().state !== 'expired') return true;
  showHud('Trial ended. Enter a license key to keep using Shift Tect', 'warn');
  navigateApp('license');
  return false;
}

function navigateApp(view) {
  showAppWindow();
  const wc = appWin.webContents;
  if (wc.isLoading()) wc.once('did-finish-load', () => wc.send('nav', view));
  else wc.send('nav', view);
}

/** Register Shift Tect as a login item (installed app only; in dev it would register the Electron binary). */
function applyLoginItem() {
  if (!isMac || !app.isPackaged || DEMO) return;
  const wanted = !!settings().launchAtLogin;
  try {
    // Skip no-op writes: an unsigned build can't register login items and would log an error on every launch.
    if (app.getLoginItemSettings().openAtLogin !== wanted) app.setLoginItemSettings({ openAtLogin: wanted, openAsHidden: true });
  } catch (err) {
    console.error('[shift] login item', err.message);
  }
}

// ---------------------------------------------------------------- state

function publicState() {
  const { history, vaults, activeVaultId, rules } = store.data;
  return {
    history,
    vaults,
    activeVaultId,
    rules,
    settings: settings(),
    catalog: core.catalog(),
    typeLabels: core.TYPE_LABELS,
    accessibility: hasAccessibility(),
    hotkeyErrors,
    demo: DEMO,
    license: licenseStatus(),
    product,
    packaged: app.isPackaged,
    version: app.getVersion(),
  };
}

let broadcastTimer = null;
function broadcast() {
  clearTimeout(broadcastTimer);
  broadcastTimer = setTimeout(() => {
    if (appWin && !appWin.isDestroyed()) appWin.webContents.send('state', publicState());
    buildTrayMenu();
  }, 30);
}

// ---------------------------------------------------------------- clipboard → history

function inputFor(item) {
  if (item.kind === 'image') return imageInput(nativeImage.createFromPath(store.imagePath(item.id)));
  return item.text;
}

function describeClip(clip) {
  if (clip.kind === 'image') return { type: 'image', input: imageInput(clip.image) };
  const d = core.detect(clip.text);
  return { type: d ? d.type : 'text', input: clip.text };
}

function isExcluded(appName) {
  const name = (appName || '').toLowerCase();
  return settings().excludedApps.some((a) => a.trim().toLowerCase() === name);
}

async function onClipboardChange(clip) {
  if (settings().paused) return;
  const source = BrowserWindow.getFocusedWindow() ? { name: 'Shift Tect', bundleId: null } : await frontmostApp();
  if (isExcluded(source.name)) return;

  let entry, input;
  if (clip.kind === 'text') {
    if (clip.text.length > 2_000_000) return;
    const d = core.detect(clip.text);
    if (!d) return;
    entry = store.addHistory({ kind: 'text', text: clip.text, type: d.type, sourceApp: source.name });
    input = clip.text;
  } else {
    const { width, height } = clip.image.getSize();
    const thumb = clip.image.resize({ width: Math.min(width, 480), quality: 'good' }).toDataURL();
    entry = store.addHistory({ kind: 'image', type: 'image', width, height, thumb, sourceApp: source.name });
    fs.writeFile(store.imagePath(entry.id), clip.image.toPNG(), () => {});
    input = imageInput(clip.image);
  }

  const rule = licenseStatus().state === 'expired' ? null : store.matchRule(entry.type, source.name);
  if (rule) applyRule(entry, rule, input, source.name);
  broadcast();
}

/** Context rule: rewrite the clipboard as soon as the copy happens. */
function applyRule(entry, rule, input, appName) {
  try {
    const output = core.runTransform(rule.transformId, input, settings());
    clipboard.writeText(output);
    watcher.sync();
    store.updateHistory(entry.id, { autoApplied: rule.transformId, output });
    const t = core.TRANSFORMS.find((x) => x.id === rule.transformId);
    if (settings().notifyAutoRules) showHud(`${core.TYPE_LABELS[entry.type]} from ${appName || 'app'} → ${t.label}`, 'ok');
  } catch (err) {
    store.updateHistory(entry.id, { autoError: err.message });
  }
}

function recordOutput(output, via, sourceApp) {
  const d = core.detect(output);
  store.addHistory({ kind: 'text', text: output, type: d ? d.type : 'text', sourceApp, via });
  broadcast();
}

// ---------------------------------------------------------------- HUD

function showHud(message, tone = 'ok') {
  if (!hud || hud.isDestroyed()) return;
  hud.webContents.send('hud', { message, tone });
  windows.positionBottomCenter(hud);
  hud.showInactive();
  clearTimeout(hudTimer);
  hudTimer = setTimeout(() => hud.hide(), 1600);
}

// ---------------------------------------------------------------- focus helpers

async function currentTarget() {
  const focused = BrowserWindow.getFocusedWindow();
  if (focused) return { self: true, window: focused };
  return { self: false, ...(await frontmostApp()) };
}

async function returnFocus(target, panel) {
  if (panel && panel.isVisible()) panel.hide();
  if (!target) return;
  if (target.self) {
    if (target.window && !target.window.isDestroyed()) target.window.focus();
  } else {
    await activateApp(target.bundleId);
  }
  await sleep(120);
}

// ---------------------------------------------------------------- in-line actions

async function smartTransform() {
  if (busy || !ensureLicensed()) return;
  busy = true;
  try {
    const target = await currentTarget();
    const session = await inline.beginCapture();
    if (!session.clip) {
      inline.cancel(session);
      showHud('Nothing selected or copied', 'warn');
      return;
    }
    const { type, input } = describeClip(session.clip);
    const t = core.primaryTransformFor(type);
    if (!t) {
      inline.cancel(session);
      showHud(`${core.TYPE_LABELS[type]}: no default transform. Try the palette (${settings().hotkeys.palette})`, 'warn');
      return;
    }
    let output;
    try {
      output = core.runTransform(t.id, input, settings());
    } catch (err) {
      inline.cancel(session);
      showHud(`Couldn't convert ${core.TYPE_LABELS[type]}: ${err.message}`, 'error');
      return;
    }
    const { pasted } = await inline.commit(session, output);
    recordOutput(output, t.id, target.self ? 'Shift Tect' : target.name);
    showHud(
      pasted ? `${core.TYPE_LABELS[type]} → ${t.label}` : `${t.label} copied. Grant Accessibility to paste in place`,
      pasted ? 'ok' : 'warn',
    );
  } finally {
    busy = false;
  }
}

function paletteData() {
  const { type, input, transforms, source } = paletteSession;
  return {
    type,
    typeLabel: core.TYPE_LABELS[type],
    source,
    preview: typeof input === 'string' ? input.slice(0, 600) : null,
    image: typeof input === 'string' ? null : input.dataUrl,
    transforms,
    accessibility: hasAccessibility(),
    vaultName: store.activeVault.name,
  };
}

async function openPalette() {
  if (busy || palette.isVisible() || !ensureLicensed()) return;
  busy = true;
  let session;
  try {
    const target = await currentTarget();
    session = await inline.beginCapture();
    if (!session.clip) {
      inline.cancel(session);
      showHud('Select or copy something first', 'warn');
      return;
    }
    const { type, input } = describeClip(session.clip);
    paletteSession = {
      session,
      target,
      type,
      input,
      source: session.source,
      transforms: core.transformsFor(type).map(({ id, label, lang }) => ({ id, label, lang })),
    };
    windows.positionAtCursor(palette);
    palette.webContents.send('palette:open', paletteData());
    palette.show();
    palette.focus();
  } finally {
    busy = false;
  }
}

async function closePalette({ commitOutput = null, label = null } = {}) {
  const ps = paletteSession;
  paletteSession = null;
  if (!ps) return;
  await returnFocus(ps.target, palette);
  if (commitOutput === null) {
    inline.cancel(ps.session);
    return;
  }
  const { pasted } = await inline.commit(ps.session, commitOutput);
  recordOutput(commitOutput, label.id, ps.target.self ? 'Shift Tect' : ps.target.name);
  showHud(pasted ? `${core.TYPE_LABELS[ps.type]} → ${label.label}` : `${label.label} copied. Grant Accessibility to paste in place`, pasted ? 'ok' : 'warn');
}

function radialData() {
  const vaults = store.data.vaults;
  const vault = store.activeVault;
  return {
    vault: {
      id: vault.id,
      name: vault.name,
      snippets: vault.snippets.slice(0, 8).map((s) => ({ id: s.id, name: s.name, preview: s.content.slice(0, 280) })),
      total: vault.snippets.length,
    },
    index: vaults.findIndex((v) => v.id === vault.id),
    count: vaults.length,
    hotkey: settings().hotkeys.radial,
  };
}

async function openRadial() {
  if (busy) return;
  if (radial.isVisible()) {
    radial.webContents.send('radial:open', radialData());
    return;
  }
  if (!ensureLicensed()) return;
  radialTarget = await currentTarget();
  windows.positionAtCursor(radial, { center: true });
  radial.webContents.send('radial:open', radialData());
  radial.show();
  radial.focus();
}

function showAppWindow() {
  if (!appWin || appWin.isDestroyed()) {
    appWin = windows.createAppWindow();
    appWin.on('close', (e) => {
      if (!quitting) {
        e.preventDefault();
        appWin.hide();
      }
    });
    appWin.once('ready-to-show', () => appWin.show());
  } else {
    appWin.show();
  }
  appWin.focus();
  if (isMac) app.focus({ steal: true });
}

// ---------------------------------------------------------------- hotkeys + tray

function registerHotkeys() {
  globalShortcut.unregisterAll();
  hotkeyErrors = {};
  const actions = { smart: smartTransform, palette: openPalette, radial: openRadial, history: showAppWindow };
  for (const [name, accel] of Object.entries(settings().hotkeys)) {
    if (!accel || !actions[name]) continue;
    try {
      if (!globalShortcut.register(accel, () => actions[name]())) hotkeyErrors[name] = 'Already in use by another app';
    } catch (err) {
      hotkeyErrors[name] = `Invalid shortcut: ${err.message}`;
    }
  }
}

const displayAccel = (a) => a || '';

function buildTrayMenu() {
  if (!tray) return;
  const s = settings();
  const menu = Menu.buildFromTemplate([
    { label: s.paused ? 'Shift Tect: paused' : `Shift Tect: watching ·${store.data.history.length} clips`, enabled: false },
    { type: 'separator' },
    { label: 'Open Shift Tect', accelerator: displayAccel(s.hotkeys.history), registerAccelerator: false, click: showAppWindow },
    { label: 'Transform selection', accelerator: displayAccel(s.hotkeys.smart), registerAccelerator: false, click: smartTransform },
    { label: 'Transform palette…', accelerator: displayAccel(s.hotkeys.palette), registerAccelerator: false, click: openPalette },
    { label: 'Vault radial…', accelerator: displayAccel(s.hotkeys.radial), registerAccelerator: false, click: openRadial },
    {
      label: `Active vault: ${store.activeVault.name}`,
      submenu: store.data.vaults.map((v) => ({
        label: `${v.name} (${v.snippets.length})`,
        type: 'radio',
        checked: v.id === store.activeVault.id,
        click: () => { store.setActiveVault(v.id); broadcast(); },
      })),
    },
    { type: 'separator' },
    { label: 'Pause watching', type: 'checkbox', checked: s.paused, click: (item) => { store.updateSettings({ paused: item.checked }); broadcast(); } },
    hasAccessibility()
      ? { label: 'Accessibility: granted', enabled: false }
      : { label: 'Grant Accessibility (for in-place paste)…', click: requestAccessibility },
    { type: 'separator' },
    licenseMenuItem(),
    { label: 'Quit Shift Tect', accelerator: 'Command+Q', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

function licenseMenuItem() {
  const l = licenseStatus();
  if (l.state === 'licensed') return { label: 'Licensed', enabled: false };
  const label = l.state === 'trial'
    ? `Trial: ${l.daysLeft} day${l.daysLeft === 1 ? '' : 's'} left. Enter license…`
    : 'Trial ended. Enter license…';
  return { label, click: () => navigateApp('license') };
}

function requestAccessibility() {
  if (!isMac) return true;
  const trusted = systemPreferences.isTrustedAccessibilityClient(true);
  if (!trusted) shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility');
  return trusted;
}

// ---------------------------------------------------------------- IPC

function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    const result = await fn(...args);
    broadcast();
    return result;
  });
}

function safeRun(id, input) {
  try {
    return { output: core.runTransform(id, input, settings()) };
  } catch (err) {
    return { error: err.message };
  }
}

function registerIpc() {
  ipcMain.handle('state:get', () => publicState());

  ipcMain.handle('history:transform', (_e, itemId, transformId) => {
    if (licenseStatus().state === 'expired') return { error: 'Your trial has ended. Enter a license key to keep transforming.' };
    const item = store.getHistory(itemId);
    if (!item) return { error: 'Clip not found' };
    return safeRun(transformId, inputFor(item));
  });
  handle('history:copyItem', (itemId) => {
    const item = store.getHistory(itemId);
    if (!item) return;
    if (item.kind === 'image') clipboard.writeImage(nativeImage.createFromPath(store.imagePath(item.id)));
    else clipboard.writeText(item.text);
    watcher.sync();
  });
  handle('history:delete', (id) => store.deleteHistory(id));
  handle('history:clear', () => store.clearHistory());
  handle('history:pin', (id, pinned) => store.updateHistory(id, { pinned }));
  ipcMain.handle('clipboard:copy', (_e, text) => {
    clipboard.writeText(text);
    watcher.sync();
  });

  handle('vault:create', (name) => store.createVault(name));
  handle('vault:rename', (id, name) => store.updateVault(id, { name }));
  handle('vault:delete', (id) => store.deleteVault(id));
  handle('vault:activate', (id) => store.setActiveVault(id));
  handle('snippet:add', (vaultId, snippet) => store.addSnippet(vaultId, snippet));
  handle('snippet:update', (vaultId, id, patch) => store.updateSnippet(vaultId, id, patch));
  handle('snippet:delete', (vaultId, id) => store.deleteSnippet(vaultId, id));
  handle('snippet:move', (vaultId, id, dir) => store.moveSnippet(vaultId, id, dir));

  handle('rule:add', (rule) => store.addRule(rule));
  handle('rule:update', (id, patch) => store.updateRule(id, patch));
  handle('rule:delete', (id) => store.deleteRule(id));

  handle('settings:update', (patch) => {
    const s = store.updateSettings(patch);
    if (patch.hotkeys) registerHotkeys();
    if (patch.pollMs) watcher.setInterval(Math.max(150, Number(s.pollMs) || 500));
    if ('launchAtLogin' in patch) applyLoginItem();
    return s;
  });

  ipcMain.handle('license:activate', (_e, key) => {
    const result = license.activate(key);
    broadcast();
    return result;
  });
  handle('license:deactivate', () => license.deactivate());
  ipcMain.handle('license:buy', () => {
    if (/^https:\/\//.test(product.purchaseUrl || '')) shell.openExternal(product.purchaseUrl);
  });
  handle('system:requestAccessibility', () => requestAccessibility());

  // palette
  ipcMain.handle('palette:preview', (_e, id) => (paletteSession ? safeRun(id, paletteSession.input) : { error: 'Closed' }));
  ipcMain.handle('palette:choose', async (_e, id) => {
    if (!paletteSession) return { error: 'Closed' };
    const result = safeRun(id, paletteSession.input);
    if (result.error) return result;
    const t = core.TRANSFORMS.find((x) => x.id === id);
    await closePalette({ commitOutput: result.output, label: t });
    return { ok: true };
  });
  ipcMain.handle('palette:saveToVault', async () => {
    if (!paletteSession || typeof paletteSession.input !== 'string') return { error: 'Only text can be saved' };
    const vault = store.activeVault;
    store.addSnippet(vault.id, { content: paletteSession.input });
    await closePalette();
    showHud(`Saved to ${vault.name}`, 'ok');
    broadcast();
    return { ok: true };
  });
  ipcMain.handle('palette:cancel', () => closePalette());

  // radial
  ipcMain.handle('radial:choose', async (_e, snippetId) => {
    const snippet = store.activeVault.snippets.find((s) => s.id === snippetId);
    const target = radialTarget;
    radialTarget = null;
    await returnFocus(target, radial);
    if (!snippet) return { error: 'Snippet not found' };
    const { pasted } = await inline.pasteText(snippet.content);
    showHud(pasted ? `Pasted "${snippet.name}"` : `"${snippet.name}" copied. Grant Accessibility to paste in place`, pasted ? 'ok' : 'warn');
    return { ok: true };
  });
  ipcMain.handle('radial:cycle', (_e, dir) => {
    store.cycleVault(dir);
    broadcast();
    return radialData();
  });
  ipcMain.handle('radial:cancel', async () => {
    const target = radialTarget;
    radialTarget = null;
    await returnFocus(target, radial);
  });
}

// ---------------------------------------------------------------- screenshots (docs)

async function captureScreenshots(dir) {
  const out = path.resolve(dir);
  fs.mkdirSync(out, { recursive: true });
  const save = async (win, name) => {
    await sleep(700);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(out, `${name}.png`), img.toPNG());
  };

  showAppWindow();
  await new Promise((r) => (appWin.webContents.isLoading() ? appWin.webContents.once('did-finish-load', r) : r()));
  for (const view of ['history', 'history-json', 'vaults', 'rules']) {
    appWin.webContents.send('demo:view', view);
    await save(appWin, `app-${view}`);
  }
  appWin.hide();

  const json = store.data.history.find((h) => h.type === 'json');
  paletteSession = {
    session: { snapshot: null, source: 'clipboard' },
    target: null,
    type: 'json',
    input: json.text,
    source: 'selection',
    transforms: core.transformsFor('json').map(({ id, label, lang }) => ({ id, label, lang })),
  };
  palette.center();
  palette.webContents.send('palette:open', paletteData());
  palette.show();
  await save(palette, 'palette');
  palette.hide();
  paletteSession = null;

  radial.center();
  radial.webContents.send('radial:open', radialData());
  radial.show();
  await save(radial, 'radial');
  radial.hide();

  hud.webContents.send('hud', { message: 'JSON → TypeScript interfaces', tone: 'ok' });
  hud.center();
  hud.showInactive();
  await save(hud, 'hud');

  quitting = true;
  app.quit();
}

/** Dev aid (SHIFT_SHOTS=dir): screenshot onboarding, License and Settings for a real (non-demo) profile. */
async function captureUiShots(dir) {
  fs.mkdirSync(dir, { recursive: true });
  showAppWindow();
  await new Promise((r) => (appWin.webContents.isLoading() ? appWin.webContents.once('did-finish-load', r) : r()));
  const save = async (name) => {
    await sleep(600);
    fs.writeFileSync(path.join(dir, `${name}.png`), (await appWin.webContents.capturePage()).toPNG());
  };
  if (!settings().onboarded) {
    for (const n of [0, 1, 2]) {
      appWin.webContents.send('demo:view', `onboard-${n}`);
      await save(`onboarding-${n + 1}`);
    }
    store.updateSettings({ onboarded: true });
    broadcast();
  }
  for (const view of ['license', 'settings']) {
    appWin.webContents.send('demo:view', view);
    await save(`ui-${view}`);
  }
  quitting = true;
  app.quit();
}

// ---------------------------------------------------------------- lifecycle

app.whenReady().then(async () => {
  if (isMac && !CAPTURE_DIR) app.dock.hide();

  store = new Store(app.getPath('userData'));
  license = new LicenseManager(app.getPath('userData'), { publicKey: require('./license-public-key') });
  if (DEMO && store.data.history.length === 0) require('./demo').seed(store);
  if (DEMO || CAPTURE_DIR) store.data.settings.onboarded = true;

  watcher = new ClipboardWatcher(clipboard, { intervalMs: settings().pollMs });
  watcher.on('change', (clip) => onClipboardChange(clip).catch((err) => console.error('[shift] clipboard', err)));
  watcher.on('error', (err) => console.error('[shift] watcher', err));
  inline = new InlineEngine({ clipboard, watcher, getSettings: settings });

  palette = windows.createPanel('palette', { width: 560, height: 420 });
  radial = windows.createPanel('radial', { width: 440, height: 440 });
  hud = windows.createPanel('hud', { width: 420, height: 64, focusable: false });
  hud.setIgnoreMouseEvents(true);
  palette.on('blur', () => { if (paletteSession && !CAPTURE_DIR) closePalette(); });
  radial.on('blur', () => { if (radial.isVisible() && !CAPTURE_DIR) { radial.hide(); radialTarget = null; } });

  registerIpc();

  if (CAPTURE_DIR) {
    await Promise.all([palette, radial, hud].map((w) => new Promise((r) => w.webContents.once('did-finish-load', r))));
    await captureScreenshots(CAPTURE_DIR);
    return;
  }

  tray = new Tray(windows.createTrayIcon());
  tray.setToolTip('Shift Tect: clipboard & asset vault');
  registerHotkeys();
  buildTrayMenu();
  watcher.start();
  applyLoginItem();

  // First run (onboarding) and demo open the window; a login-item launch stays in the menu bar.
  if (DEMO || !settings().onboarded) showAppWindow();
  if (process.env.SHIFT_SHOTS) captureUiShots(path.resolve(process.env.SHIFT_SHOTS));
  // Refresh trial countdown / expiry (tray label, banner) even if the app runs for days.
  setInterval(broadcast, 60 * 60 * 1000);
});

app.on('second-instance', () => showAppWindow());
app.on('activate', () => showAppWindow());
app.on('before-quit', () => {
  quitting = true;
  if (store) store.flush();
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  // menu-bar app: keep running with no windows
});
