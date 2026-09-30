'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const uid = () => crypto.randomUUID();

const DEFAULT_SETTINGS = {
  hotkeys: {
    smart: 'Control+Alt+S',
    palette: 'Control+Alt+P',
    radial: 'Control+Alt+Space',
    history: 'Control+Alt+H',
  },
  pollMs: 500,
  historyLimit: 200,
  tailwindPrefix: 'bg',
  componentName: 'Icon',
  restoreClipboard: true,
  pasteDelayMs: 350,
  notifyAutoRules: true,
  paused: false,
  launchAtLogin: false,
  onboarded: false,
  excludedApps: ['1Password', '1Password 7', 'Bitwarden', 'LastPass', 'Dashlane', 'Keychain Access', 'Passwords'],
};

function starterVault() {
  const s = (name, content) => ({ id: uid(), name, content });
  return {
    id: uid(),
    name: 'Starter',
    snippets: [
      s('cn() helper', "import { clsx, type ClassValue } from 'clsx';\nimport { twMerge } from 'tailwind-merge';\n\nexport function cn(...inputs: ClassValue[]) {\n  return twMerge(clsx(inputs));\n}\n"),
      s('Flex center', 'flex items-center justify-center'),
      s('useEffect + cleanup', 'useEffect(() => {\n  const controller = new AbortController();\n\n  return () => controller.abort();\n}, []);'),
      s('fetch JSON', "const res = await fetch(url, { headers: { Accept: 'application/json' } });\nif (!res.ok) throw new Error(`HTTP ${res.status}`);\nconst data = await res.json();"),
      s('Visually hidden', 'sr-only'),
      s('Media query (md)', '@media (min-width: 768px) {\n  \n}'),
      s('Card shell', '<div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">\n  \n</div>'),
      s('TODO comment', '// TODO(jake): '),
    ],
  };
}

function defaultData() {
  const vault = starterVault();
  return {
    version: 1,
    history: [],
    vaults: [vault],
    activeVaultId: vault.id,
    rules: [
      { id: uid(), type: 'svg', app: 'Figma', transformId: 'svg.toJsx', enabled: false },
      { id: uid(), type: 'color', app: '*', transformId: 'color.toTailwind', enabled: false },
    ],
    settings: DEFAULT_SETTINGS,
  };
}

/** JSON-file store in Electron's userData with debounced writes. */
class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'shift-data.json');
    this.imageDir = path.join(dir, 'images');
    fs.mkdirSync(this.imageDir, { recursive: true });
    this.data = this.load();
    this.timer = null;
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const base = defaultData();
      return {
        ...base,
        ...raw,
        settings: { ...DEFAULT_SETTINGS, ...raw.settings, hotkeys: { ...DEFAULT_SETTINGS.hotkeys, ...(raw.settings || {}).hotkeys } },
      };
    } catch {
      return defaultData();
    }
  }

  save() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 250);
  }

  flush() {
    clearTimeout(this.timer);
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  // ----- history -----

  addHistory(item) {
    const entry = { id: uid(), createdAt: new Date().toISOString(), pinned: false, ...item };
    const h = this.data.history;
    // Re-copying the same text moves it to the top instead of duplicating it.
    if (entry.kind === 'text') {
      const dup = h.findIndex((x) => x.kind === 'text' && x.text === entry.text);
      if (dup >= 0) {
        entry.pinned = h[dup].pinned;
        h.splice(dup, 1);
      }
    }
    h.unshift(entry);
    this.prune();
    this.save();
    return entry;
  }

  prune() {
    const limit = this.data.settings.historyLimit;
    const h = this.data.history;
    let unpinned = 0;
    this.data.history = h.filter((item) => {
      if (item.pinned) return true;
      unpinned++;
      if (unpinned <= limit) return true;
      this.removeImageFile(item);
      return false;
    });
  }

  getHistory(id) {
    return this.data.history.find((h) => h.id === id);
  }

  updateHistory(id, patch) {
    const item = this.getHistory(id);
    if (item) Object.assign(item, patch);
    this.save();
    return item;
  }

  deleteHistory(id) {
    const item = this.getHistory(id);
    if (item) this.removeImageFile(item);
    this.data.history = this.data.history.filter((h) => h.id !== id);
    this.save();
  }

  clearHistory() {
    for (const item of this.data.history) if (!item.pinned) this.removeImageFile(item);
    this.data.history = this.data.history.filter((h) => h.pinned);
    this.save();
  }

  imagePath(id) {
    return path.join(this.imageDir, `${id}.png`);
  }

  removeImageFile(item) {
    if (item.kind !== 'image') return;
    fs.rm(this.imagePath(item.id), { force: true }, () => {});
  }

  // ----- vaults -----

  get activeVault() {
    return this.data.vaults.find((v) => v.id === this.data.activeVaultId) || this.data.vaults[0];
  }

  createVault(name) {
    const vault = { id: uid(), name: name || 'New vault', snippets: [] };
    this.data.vaults.push(vault);
    this.save();
    return vault;
  }

  updateVault(id, patch) {
    const v = this.data.vaults.find((x) => x.id === id);
    if (v) Object.assign(v, patch);
    this.save();
  }

  deleteVault(id) {
    if (this.data.vaults.length <= 1) throw new Error('Keep at least one vault');
    this.data.vaults = this.data.vaults.filter((v) => v.id !== id);
    if (this.data.activeVaultId === id) this.data.activeVaultId = this.data.vaults[0].id;
    this.save();
  }

  setActiveVault(id) {
    if (this.data.vaults.some((v) => v.id === id)) this.data.activeVaultId = id;
    this.save();
  }

  cycleVault(dir) {
    const vs = this.data.vaults;
    const i = vs.findIndex((v) => v.id === this.activeVault.id);
    this.data.activeVaultId = vs[(i + dir + vs.length) % vs.length].id;
    this.save();
    return this.activeVault;
  }

  addSnippet(vaultId, { name, content }) {
    const v = this.data.vaults.find((x) => x.id === vaultId);
    if (!v) throw new Error('Vault not found');
    const snippet = { id: uid(), name: name || content.split('\n')[0].slice(0, 40), content };
    v.snippets.push(snippet);
    this.save();
    return snippet;
  }

  updateSnippet(vaultId, snippetId, patch) {
    const v = this.data.vaults.find((x) => x.id === vaultId);
    const s = v && v.snippets.find((x) => x.id === snippetId);
    if (s) Object.assign(s, patch);
    this.save();
  }

  deleteSnippet(vaultId, snippetId) {
    const v = this.data.vaults.find((x) => x.id === vaultId);
    if (v) v.snippets = v.snippets.filter((s) => s.id !== snippetId);
    this.save();
  }

  moveSnippet(vaultId, snippetId, dir) {
    const v = this.data.vaults.find((x) => x.id === vaultId);
    if (!v) return;
    const i = v.snippets.findIndex((s) => s.id === snippetId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= v.snippets.length) return;
    [v.snippets[i], v.snippets[j]] = [v.snippets[j], v.snippets[i]];
    this.save();
  }

  // ----- rules -----

  addRule(rule) {
    const r = { id: uid(), type: 'json', app: '*', transformId: 'json.toTypeScript', enabled: true, ...rule };
    this.data.rules.push(r);
    this.save();
    return r;
  }

  updateRule(id, patch) {
    const r = this.data.rules.find((x) => x.id === id);
    if (r) Object.assign(r, patch);
    this.save();
  }

  deleteRule(id) {
    this.data.rules = this.data.rules.filter((r) => r.id !== id);
    this.save();
  }

  /** First enabled rule for a detected type + source app ('*' matches any app). */
  matchRule(type, appName) {
    const app = (appName || '').toLowerCase();
    return this.data.rules.find(
      (r) => r.enabled && r.type === type && (r.app === '*' || r.app.trim().toLowerCase() === app),
    );
  }

  // ----- settings -----

  updateSettings(patch) {
    const s = this.data.settings;
    this.data.settings = { ...s, ...patch, hotkeys: { ...s.hotkeys, ...(patch.hotkeys || {}) } };
    this.prune();
    this.save();
    return this.data.settings;
  }
}

module.exports = { Store, DEFAULT_SETTINGS, defaultData, uid };
