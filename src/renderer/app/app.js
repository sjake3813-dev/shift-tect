'use strict';

const api = window.shift;

const ui = {
  view: 'history',
  selectedId: null,
  search: '',
  typeFilter: null,
  transformId: null,
  vaultId: null,
  editing: null, // snippet id | 'new' | null
  recording: null, // hotkey name being recorded
  onboardStep: 0,
  onboardLogin: true, // "launch at login" choice made during onboarding
  licenseKey: '',
  licenseError: '',
  cache: new Map(), // `${itemId}|${transformId}` → { output } | { error }
};
let state = null;

// ---------------------------------------------------------------- helpers

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'readOnly' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const typeLabel = (t) => (state.typeLabels && state.typeLabels[t]) || t;
const badge = (type) => h('span', { class: 'badge', style: { '--type': `var(--t-${type})` } }, typeLabel(type));
const kbd = (accel) =>
  (accel || '—').split('+').map((k) => h('span', { class: 'kbd' }, { Control: '⌃', Alt: '⌥', Option: '⌥', Shift: '⇧', Command: '⌘', CommandOrControl: '⌘', Space: 'Space' }[k] || k));

function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

const transformsFor = (type) => {
  const list = state.catalog.filter((t) => t.types.includes(type));
  return [...list.filter((t) => !t.universal), ...list.filter((t) => t.universal)];
};
const primaryFor = (type) => (type === 'text' ? null : state.catalog.find((t) => t.primary && t.types.includes(type)));
const transformLabel = (id) => (state.catalog.find((t) => t.id === id) || {}).label || id;

function transformResult(itemId, transformId) {
  const key = `${itemId}|${transformId}`;
  if (ui.cache.has(key)) return ui.cache.get(key);
  ui.cache.set(key, { pending: true });
  api.transformItem(itemId, transformId).then((res) => {
    ui.cache.set(key, res);
    render();
  });
  return { pending: true };
}

let toastTimer;
function flash(btn, text = 'Copied') {
  const old = btn.textContent;
  btn.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (btn.textContent = old), 900);
}

// ---------------------------------------------------------------- render root

function render() {
  if (!state) return;
  const active = document.activeElement;
  const fk = active && active.dataset ? active.dataset.fk : null;
  const sel = fk && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  const listScroll = document.querySelector('.list')?.scrollTop;

  renderNav();
  renderStatus();
  renderOnboarding();
  const views = { history: viewHistory, vaults: viewVaults, rules: viewRules, settings: viewSettings, license: viewLicense };
  const expired = state.license.state === 'expired' && ui.view !== 'license';
  document.getElementById('main').replaceChildren(
    ...(expired ? [h('button', { class: 'banner warn lockbar', onClick: () => go('license') }, 'Your trial has ended. Transforms, the palette, the vault radial and context rules are locked. Enter a license key →')] : []),
    ...views[ui.view](),
  );

  if (listScroll !== undefined && document.querySelector('.list')) document.querySelector('.list').scrollTop = listScroll;
  if (fk) {
    const el = document.querySelector(`[data-fk="${fk}"]`);
    if (el) {
      el.focus();
      if (sel && el.setSelectionRange) try { el.setSelectionRange(...sel); } catch { /* not a text input */ }
    }
  }
}

function go(view) {
  ui.view = view;
  ui.editing = null;
  ui.recording = null;
  render();
}

function renderNav() {
  const items = [
    ['history', '⌘', 'History', state.history.length],
    ['vaults', '◎', 'Vaults', state.vaults.length],
    ['rules', '⚡︎', 'Context rules', state.rules.filter((r) => r.enabled).length],
    ['settings', '⚙︎', 'Settings', null],
    ['license', '✦', 'License', null],
  ];
  document.getElementById('nav').replaceChildren(
    ...items.map(([id, icon, label, count]) =>
      h('button', { class: `nav-item${ui.view === id ? ' active' : ''}`, onClick: () => go(id) },
        h('span', { style: { width: '14px', 'text-align': 'center' } }, icon), label,
        count !== null ? h('span', { class: 'count' }, count) : null)),
  );
}

function trialLabel() {
  const l = state.license;
  if (l.state === 'licensed') return null;
  return l.state === 'trial' ? `Trial: ${l.daysLeft} day${l.daysLeft === 1 ? '' : 's'} left` : 'Trial ended';
}

function renderStatus() {
  const s = state.settings;
  const trial = trialLabel();
  document.getElementById('status').replaceChildren(
    trial ? h('div', null, h('span', { class: `dot${state.license.state === 'expired' ? ' warn' : ''}` }), h('a', { href: '#', onClick: (e) => { e.preventDefault(); go('license'); } }, trial)) : null,
    h('div', null, h('span', { class: `dot${s.paused ? ' off' : ''}` }), s.paused ? 'Paused' : 'Watching clipboard'),
    state.accessibility
      ? h('div', null, h('span', { class: 'dot' }), 'In-place paste on')
      : h('div', null, h('span', { class: 'dot warn' }), h('a', { href: '#', onClick: (e) => { e.preventDefault(); api.requestAccessibility(); } }, 'Grant Accessibility')),
    h('div', { class: 'row', style: { gap: '4px' } }, kbd(s.hotkeys.smart), h('span', { style: { 'margin-left': '4px' } }, 'transform')),
    h('div', { class: 'row', style: { gap: '4px' } }, kbd(s.hotkeys.radial), h('span', { style: { 'margin-left': '4px' } }, 'vault')),
  );
}

function head(title, sub, ...right) {
  return h('header', { class: 'view-head' }, h('h1', null, title), sub ? h('span', { class: 'sub' }, sub) : null, h('span', { class: 'spacer' }), ...right);
}

// ---------------------------------------------------------------- history

function filteredHistory() {
  const q = ui.search.trim().toLowerCase();
  return state.history.filter((item) => {
    if (ui.typeFilter && item.type !== ui.typeFilter) return false;
    if (!q) return true;
    return (item.text || '').toLowerCase().includes(q) || (item.sourceApp || '').toLowerCase().includes(q);
  });
}

function select(id) {
  if (ui.selectedId !== id) ui.transformId = null;
  ui.selectedId = id;
  render();
}

function viewHistory() {
  const items = filteredHistory();
  if (!items.some((i) => i.id === ui.selectedId)) ui.selectedId = items[0] ? items[0].id : null;
  const item = state.history.find((i) => i.id === ui.selectedId);
  const types = [...new Set(state.history.map((i) => i.type))];

  const list = h('div', { class: 'list-col' },
    h('div', { class: 'list-tools' },
      h('input', {
        class: 'input', placeholder: 'Search clips or apps…', value: ui.search, 'data-fk': 'search',
        onInput: (e) => { ui.search = e.target.value; render(); },
      }),
      types.length > 1
        ? h('div', { class: 'chips' },
          h('button', { class: `chip${!ui.typeFilter ? ' on' : ''}`, onClick: () => { ui.typeFilter = null; render(); } }, 'All'),
          types.map((t) => h('button', { class: `chip${ui.typeFilter === t ? ' on' : ''}`, onClick: () => { ui.typeFilter = ui.typeFilter === t ? null : t; render(); } }, typeLabel(t))))
        : null),
    h('div', { class: 'list' },
      items.length
        ? items.map((i) => clipRow(i))
        : h('div', { class: 'empty' }, h('div', null, h('strong', null, state.history.length ? 'No matches' : 'Copy something'), state.history.length ? 'Try another search or filter.' : 'JSON, SVG, colors, CSS, CSV, JWTs, URLs and images are detected automatically.'))));

  return [
    head('History', `${state.history.length} clips`,
      h('button', { class: 'btn ghost sm', onClick: () => api.clearHistory() }, 'Clear unpinned')),
    h('div', { class: 'history' }, list, item ? detail(item) : h('div', { class: 'empty' }, h('div', null, h('strong', null, 'Nothing selected')))),
  ];
}

function clipRow(item) {
  let body;
  if (item.kind === 'image') body = [h('img', { src: item.thumb, alt: '' }), `${item.width}×${item.height}`];
  else if (item.type === 'color') body = [h('span', { class: 'swatch-chip', style: { background: item.text.trim().replace(/;$/, '') } }), item.text.trim()];
  else body = item.text.replace(/\s+/g, ' ').trim().slice(0, 160);
  return h('button', { class: `clip${item.id === ui.selectedId ? ' sel' : ''}`, onClick: () => select(item.id) },
    h('div', { class: 'clip-top' },
      badge(item.type),
      item.autoApplied ? h('span', { class: 'auto' }, 'AUTO') : null,
      item.via ? h('span', { class: 'auto', style: { color: 'var(--accent)' } }, 'OUTPUT') : null,
      item.pinned ? h('span', { class: 'pin' }, '●') : null,
      h('span', { class: 'meta' }, `${item.sourceApp || 'Unknown'} · ${timeAgo(item.createdAt)}`)),
    h('div', { class: 'clip-body' }, body));
}

function codeCard(title, text, extra = []) {
  return h('div', { class: 'card' },
    h('div', { class: 'card-head' }, title, h('span', { class: 'spacer' }), ...extra),
    h('div', { class: 'code' }, h('pre', null, text.length > 20000 ? `${text.slice(0, 20000)}\n… (${text.length - 20000} more characters)` : text)));
}

function previewCard(item) {
  if (item.kind === 'image') {
    return h('div', { class: 'card' },
      h('div', { class: 'card-head' }, `Image · ${item.width}×${item.height}`),
      h('div', { class: 'preview-visual checker' }, h('img', { src: item.thumb, alt: '' })));
  }
  if (item.type === 'color') {
    const val = (id) => {
      const r = transformResult(item.id, id);
      return r.output || (r.error ? '—' : '…');
    };
    return h('div', { class: 'card color-preview' },
      h('div', { class: 'color-big checker' }, h('div', { style: { background: item.text.trim().replace(/;$/, ''), height: '100%', 'min-height': '120px' } })),
      h('div', { class: 'color-values' },
        h('span', null, 'HEX'), h('span', null, val('color.toHex')),
        h('span', null, 'RGB'), h('span', null, val('color.toRgb')),
        h('span', null, 'HSL'), h('span', null, val('color.toHsl')),
        h('span', null, 'Tailwind'), h('span', null, val('color.toTailwind'))));
  }
  if (item.type === 'svg') {
    return h('div', { class: 'card' },
      h('div', { class: 'preview-visual svg checker' }, h('img', { src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(item.text)}`, alt: '' })),
      h('div', { class: 'code' }, h('pre', null, item.text)));
  }
  return codeCard(`Original · ${item.text.length.toLocaleString()} chars`, item.text);
}

function detail(item) {
  const transforms = transformsFor(item.type);
  const primary = primaryFor(item.type);
  const current = ui.transformId || (item.autoApplied ? null : primary && primary.id);
  const result = current ? transformResult(item.id, current) : null;
  const saveTarget = state.vaults.find((v) => v.id === state.activeVaultId) || state.vaults[0];

  const copyBtn = h('button', { class: 'btn primary sm', onClick: (e) => { api.copyItem(item.id); flash(e.currentTarget); } }, 'Copy');
  return h('section', { class: 'detail' },
    h('div', { class: 'detail-head' },
      badge(item.type),
      h('span', { class: 'meta' }, `from ${item.sourceApp || 'Unknown app'} · ${new Date(item.createdAt).toLocaleString()}`, item.via ? ` · output of ${transformLabel(item.via)}` : ''),
      h('div', { class: 'actions' },
        copyBtn,
        h('button', { class: 'btn sm', onClick: () => api.pinItem(item.id, !item.pinned) }, item.pinned ? 'Unpin' : 'Pin'),
        item.kind === 'text'
          ? h('button', { class: 'btn sm', title: `Save to ${saveTarget.name}`, onClick: (e) => { api.addSnippet(saveTarget.id, { content: item.text }); flash(e.currentTarget, 'Saved'); } }, 'Save to vault')
          : null,
        h('button', { class: 'btn sm ghost danger', onClick: () => api.deleteItem(item.id) }, 'Delete'))),

    item.autoApplied
      ? [h('div', { class: 'banner' }, `⚡︎ Context rule applied: ${typeLabel(item.type)} from ${item.sourceApp} → ${transformLabel(item.autoApplied)}. Your clipboard holds the converted version.`),
        codeCard(`Auto output · ${transformLabel(item.autoApplied)}`, item.output || '', [
          h('button', { class: 'btn sm', onClick: (e) => { api.copyText(item.output); flash(e.currentTarget); } }, 'Copy')])]
      : null,
    item.autoError ? h('div', { class: 'banner warn' }, `Context rule failed: ${item.autoError}`) : null,

    previewCard(item),

    h('div', { class: 'section-label' }, 'Transform'),
    h('div', { class: 'transforms' },
      transforms.map((t) => h('button', {
        class: `tf${current === t.id ? ' on' : ''}`,
        onClick: () => { ui.transformId = t.id; render(); },
      }, t.label, primary && primary.id === t.id ? h('span', { class: 'star', title: 'Smart hotkey default' }, '★') : null))),

    result
      ? result.error
        ? h('div', { class: 'card' }, h('div', { class: 'card-head' }, transformLabel(current)), h('div', { class: 'error' }, result.error))
        : result.pending
          ? h('div', { class: 'card' }, h('div', { class: 'card-head' }, transformLabel(current)), h('div', { class: 'code' }, h('pre', null, '…')))
          : codeCard(transformLabel(current), result.output, [
            h('button', { class: 'btn sm', onClick: (e) => { api.copyText(result.output); flash(e.currentTarget); } }, 'Copy'),
            h('button', { class: 'btn sm', onClick: (e) => { api.addSnippet(saveTarget.id, { name: transformLabel(current), content: result.output }); flash(e.currentTarget, 'Saved'); } }, 'Save to vault')])
      : null);
}

// ---------------------------------------------------------------- vaults

function viewVaults() {
  if (!state.vaults.some((v) => v.id === ui.vaultId)) ui.vaultId = state.activeVaultId;
  const vault = state.vaults.find((v) => v.id === ui.vaultId);

  return [
    head('Vaults', 'The active vault opens in the radial menu',
      h('span', { class: 'row', style: { gap: '3px' } }, kbd(state.settings.hotkeys.radial)),
      h('button', { class: 'btn sm', onClick: async () => { const v = await api.createVault('New vault'); ui.vaultId = v.id; } }, '+ New vault')),
    h('div', { class: 'vaults' },
      h('div', { class: 'vault-list' },
        state.vaults.map((v) => h('button', { class: `vault-item${v.id === ui.vaultId ? ' sel' : ''}`, onClick: () => { ui.vaultId = v.id; ui.editing = null; render(); } },
          h('span', null, v.name),
          v.id === state.activeVaultId ? h('span', { class: 'active-tag' }, 'Active') : null,
          h('span', { class: 'n' }, v.snippets.length)))),
      vault ? vaultEditor(vault) : null),
  ];
}

function vaultEditor(vault) {
  const isActive = vault.id === state.activeVaultId;
  return h('section', { class: 'vault-edit' },
    h('div', { class: 'row' },
      h('input', {
        class: 'input', value: vault.name, 'data-fk': `vault-name-${vault.id}`, style: { width: '260px', 'font-weight': '600' },
        onChange: (e) => api.renameVault(vault.id, e.target.value.trim() || 'Untitled vault'),
      }),
      h('button', { class: 'btn sm primary', disabled: isActive, onClick: () => api.activateVault(vault.id) }, isActive ? 'Active in radial' : 'Make active'),
      h('span', { class: 'spacer', style: { flex: '1' } }),
      h('button', { class: 'btn sm', onClick: () => { ui.editing = 'new'; render(); } }, '+ Snippet'),
      h('button', { class: 'btn sm ghost danger', disabled: state.vaults.length <= 1, onClick: () => api.deleteVault(vault.id) }, 'Delete vault')),

    ui.editing === 'new' ? snippetForm(vault, null) : null,

    vault.snippets.length
      ? h('div', { class: 'slots' },
        vault.snippets.map((s, i) => (ui.editing === s.id
          ? snippetForm(vault, s)
          : h('div', { class: `slot${i >= 8 ? ' overflow' : ''}` },
            h('div', { class: 'slot-head' },
              i < 8 ? h('span', { class: 'kbd' }, i + 1) : h('span', { class: 'badge' }, 'not in radial'),
              h('span', { class: 'name' }, s.name)),
            h('pre', null, s.content),
            h('div', { class: 'slot-foot' },
              h('button', { class: 'btn ghost sm', disabled: i === 0, title: 'Move earlier', onClick: () => api.moveSnippet(vault.id, s.id, -1) }, '↑'),
              h('button', { class: 'btn ghost sm', disabled: i === vault.snippets.length - 1, title: 'Move later', onClick: () => api.moveSnippet(vault.id, s.id, 1) }, '↓'),
              h('span', { class: 'spacer' }),
              h('button', { class: 'btn ghost sm', onClick: (e) => { api.copyText(s.content); flash(e.currentTarget); } }, 'Copy'),
              h('button', { class: 'btn ghost sm', onClick: () => { ui.editing = s.id; render(); } }, 'Edit'),
              h('button', { class: 'btn ghost sm danger', onClick: () => api.deleteSnippet(vault.id, s.id) }, 'Delete'))))))
      : h('div', { class: 'empty' }, h('div', null, h('strong', null, 'Empty vault'), 'Add snippets here, or use "Save to vault" on any clip.')));
}

function snippetForm(vault, snippet) {
  const name = h('input', { class: 'input', placeholder: 'Name (shown in the radial)', value: snippet ? snippet.name : '', 'data-fk': 'snippet-name' });
  const content = h('textarea', { class: 'input', placeholder: 'Snippet content…', 'data-fk': 'snippet-content' });
  content.value = snippet ? snippet.content : '';
  const save = () => {
    if (!content.value.trim()) return;
    ui.editing = null;
    if (snippet) api.updateSnippet(vault.id, snippet.id, { name: name.value.trim() || snippet.name, content: content.value });
    else api.addSnippet(vault.id, { name: name.value.trim(), content: content.value });
  };
  return h('div', { class: 'editor', style: snippet ? {} : { 'max-width': '640px' } },
    name, content,
    h('div', { class: 'row' },
      h('button', { class: 'btn sm primary', onClick: save }, snippet ? 'Save' : 'Add snippet'),
      h('button', { class: 'btn sm ghost', onClick: () => { ui.editing = null; render(); } }, 'Cancel')));
}

// ---------------------------------------------------------------- rules

function viewRules() {
  const types = Object.keys(state.typeLabels);
  const apps = [...new Set(state.history.map((i) => i.sourceApp).filter(Boolean))];
  return [
    head('Context rules', 'Transform automatically at copy time',
      h('button', { class: 'btn sm primary', onClick: () => api.addRule({ type: 'json', app: '*', transformId: 'json.toTypeScript', enabled: true }) }, '+ Rule')),
    h('div', { class: 'view-body' },
      h('p', { class: 'lede' }, 'When a copy matches a rule, Shift Tect converts it the moment you copy and your next ⌘V pastes the converted version. The original stays in History. Use ', h('code', null, '*'), ' for any app.'),
      h('datalist', { id: 'apps' }, apps.map((a) => h('option', { value: a }))),
      h('div', { class: 'rules' },
        state.rules.length
          ? state.rules.map((r) => ruleRow(r, types))
          : h('div', { class: 'empty' }, h('div', null, h('strong', null, 'No rules yet'), 'Example: SVG copied from Figma → JSX markup.')))),
  ];
}

function ruleRow(r, types) {
  const options = transformsFor(r.type);
  return h('div', { class: 'rule' },
    h('button', { class: `toggle${r.enabled ? ' on' : ''}`, title: r.enabled ? 'Enabled' : 'Disabled', onClick: () => api.updateRule(r.id, { enabled: !r.enabled }) }),
    h('span', { class: 'word' }, 'When'),
    h('select', {
      class: 'input',
      onChange: (e) => {
        const first = primaryFor(e.target.value) || transformsFor(e.target.value)[0];
        api.updateRule(r.id, { type: e.target.value, transformId: first ? first.id : '' });
      },
    }, types.map((t) => h('option', { value: t, selected: t === r.type }, typeLabel(t)))),
    h('span', { class: 'word' }, 'is copied from'),
    h('input', { class: 'input app', list: 'apps', value: r.app, placeholder: '* any app', 'data-fk': `rule-app-${r.id}`, onChange: (e) => api.updateRule(r.id, { app: e.target.value.trim() || '*' }) }),
    h('span', { class: 'word' }, '→'),
    h('select', { class: 'input', onChange: (e) => api.updateRule(r.id, { transformId: e.target.value }) },
      options.map((t) => h('option', { value: t.id, selected: t.id === r.transformId }, t.label))),
    h('span', { class: 'spacer' }),
    h('button', { class: 'btn ghost sm danger', onClick: () => api.deleteRule(r.id) }, 'Remove'));
}

// ---------------------------------------------------------------- license

const fmtDate = (ms) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

function viewLicense() {
  const l = state.license;
  const p = state.product;

  const status = {
    trial: [h('span', { class: 'badge', style: { '--type': 'var(--accent)' } }, 'Trial'),
      h('strong', null, `${l.daysLeft} day${l.daysLeft === 1 ? '' : 's'} left`),
      h('span', { class: 'meta' }, `Full access until ${fmtDate(l.trialEndsAt)}`)],
    expired: [h('span', { class: 'badge', style: { '--type': 'var(--warn)' } }, 'Trial ended'),
      h('strong', null, 'Shift Tect is locked'),
      h('span', { class: 'meta' }, `Your trial ended ${fmtDate(l.trialEndsAt)}`)],
    licensed: [h('span', { class: 'badge', style: { '--type': 'var(--ok)' } }, 'Licensed'),
      h('strong', null, l.email === 'demo' ? 'Demo mode' : `Licensed to ${l.email}`),
      h('span', { class: 'meta' }, 'Thank you for supporting Shift Tect.')],
  }[l.state];

  const keyInput = h('input', {
    class: 'input mono', placeholder: 'SHIFT-…', value: ui.licenseKey, 'data-fk': 'license-key', spellcheck: false,
    onInput: (e) => { ui.licenseKey = e.target.value; },
    onKeydown: (e) => { if (e.key === 'Enter') activate(); },
  });
  async function activate() {
    const res = await api.activateLicense(ui.licenseKey);
    ui.licenseError = res.ok ? '' : res.error;
    if (res.ok) ui.licenseKey = '';
    render();
  }

  return [
    head('License', null),
    h('div', { class: 'view-body' }, h('div', { class: 'settings' },
      h('div', { class: 'group' }, h('div', { class: 'group-box license-status' }, status)),

      l.state === 'licensed'
        ? h('div', { class: 'group' }, h('div', { class: 'group-box' },
          setting('Use Shift Tect on another Mac?', 'Remove the license here, then enter it on the other Mac.',
            h('button', { class: 'btn sm', onClick: () => api.deactivateLicense() }, 'Remove license from this Mac'))))
        : [
          l.state === 'expired'
            ? h('p', { class: 'lede' }, 'Shift Tect still records your clipboard history, and your vaults and rules are safe. Transforms, the palette, the vault radial and context rules unlock again as soon as you enter a license key.')
            : h('p', { class: 'lede' }, 'You have full access during the trial, no card needed. Buy a license to keep Shift Tect going afterwards.'),
          h('div', { class: 'group' }, h('h2', null, 'Have a license key?'), h('div', { class: 'group-box license-entry' },
            keyInput,
            h('button', { class: 'btn primary', disabled: !ui.licenseKey.trim(), onClick: activate }, 'Activate'),
            ui.licenseError ? h('div', { class: 'field-error' }, ui.licenseError) : null)),
          h('div', { class: 'group' }, h('div', { class: 'row' },
            p.purchaseUrl ? h('button', { class: 'btn primary', onClick: () => api.buyLicense() }, p.priceLabel ? `Buy Shift Tect · ${p.priceLabel}` : 'Buy Shift Tect') : null,
            p.supportEmail ? h('span', { class: 'meta' }, `Questions? ${p.supportEmail}`) : null,
            !p.purchaseUrl && !p.supportEmail ? h('span', { class: 'meta' }, 'To buy a license, contact the person who gave you Shift Tect.') : null)),
        ],

      h('div', { class: 'meta', style: { color: 'var(--text-3)' } }, `Shift Tect ${state.version}`),
    )),
  ];
}

// ---------------------------------------------------------------- onboarding

const SAMPLE_JSON = '{"id":42,"name":"Ada Lovelace","email":"ada@example.com","tags":["math","code"],"active":true}';

function renderOnboarding() {
  let root = document.getElementById('onboarding');
  const show = !state.settings.onboarded && !state.demo;
  if (!show) { if (root) root.remove(); return; }
  if (!root) {
    root = h('div', { id: 'onboarding', class: 'onboard' });
    document.body.append(root);
  }

  const s = state.settings;
  const step = ui.onboardStep;
  const next = () => { ui.onboardStep++; render(); };
  const dots = h('div', { class: 'dots' }, [0, 1, 2].map((i) => h('span', { class: i === step ? 'on' : '' })));
  const trialDays = state.license.state === 'trial' ? state.license.daysLeft : 14;

  const steps = [
    () => [
      h('div', { class: 'ob-logo' }, '⇧'),
      h('h1', null, 'Welcome to Shift Tect'),
      h('p', null, 'Copy something and Shift Tect already knows what it is. Press a hotkey to turn it into what you need, right where you are typing.'),
      h('ul', null,
        h('li', null, h('strong', null, 'SVG → JSX'), ' straight from Figma'),
        h('li', null, h('strong', null, 'JSON → TypeScript'), ' or Zod, in place'),
        h('li', null, h('strong', null, 'Hex → Tailwind'), ' class, JWT decoding, CSS → utilities and more'),
        h('li', null, h('strong', null, 'Project vaults'), ' for the snippets you paste every day')),
      h('p', { class: 'fine' }, `Your ${trialDays}-day free trial has started. No card needed.`),
      h('div', { class: 'ob-actions' }, h('button', { class: 'btn primary', onClick: next }, 'Get started')),
    ],
    () => [
      h('div', { class: 'ob-logo' }, '⌘'),
      h('h1', null, 'Let Shift Tect paste for you'),
      h('p', null, 'To copy your selection and paste the result back in place, macOS needs you to allow Shift Tect under Accessibility. Shift Tect never reads what you type.'),
      state.accessibility
        ? h('div', { class: 'banner' }, '✓ Accessibility is on. In-place paste is ready.')
        : [
          h('ol', null,
            h('li', null, 'Click “Open System Settings” below.'),
            h('li', null, 'Switch on Shift Tect in the Accessibility list.'),
            h('li', null, 'Come back here. This screen updates by itself.')),
          h('div', { class: 'row' }, h('button', { class: 'btn primary', onClick: () => api.requestAccessibility() }, 'Open System Settings')),
          h('p', { class: 'fine' }, 'You can skip this. Shift Tect will then leave results on your clipboard for you to paste with ⌘V.'),
        ],
      h('div', { class: 'ob-actions' },
        h('button', { class: 'btn ghost', onClick: () => { ui.onboardStep--; render(); } }, 'Back'),
        h('button', { class: `btn${state.accessibility ? ' primary' : ''}`, onClick: next }, state.accessibility ? 'Continue' : 'Skip for now')),
    ],
    () => [
      h('div', { class: 'ob-logo' }, '✦'),
      h('h1', null, 'Try it'),
      h('p', null, 'Copy this sample, then press ', kbd(s.hotkeys.palette), ' to open the transform palette. Pick “TypeScript interfaces” to paste it back converted.'),
      h('pre', { class: 'ob-sample' }, SAMPLE_JSON),
      h('div', { class: 'row' }, h('button', { class: 'btn sm', onClick: (e) => { api.copyText(SAMPLE_JSON); flash(e.currentTarget, 'Copied. Now press the hotkey'); } }, 'Copy sample')),
      h('div', { class: 'ob-keys' },
        h('span', null, 'Smart transform'), h('span', { class: 'row' }, kbd(s.hotkeys.smart)),
        h('span', null, 'Palette'), h('span', { class: 'row' }, kbd(s.hotkeys.palette)),
        h('span', null, 'Vault radial'), h('span', { class: 'row' }, kbd(s.hotkeys.radial)),
        h('span', null, 'Open Shift Tect'),h('span', { class: 'row' }, kbd(s.hotkeys.history))),
      state.packaged
        ? h('label', { class: 'ob-check' },
          h('input', { type: 'checkbox', checked: ui.onboardLogin, onChange: (e) => { ui.onboardLogin = e.target.checked; } }),
          'Start Shift Tect when I log in (it lives quietly in the menu bar)')
        : null,
      h('div', { class: 'ob-actions' },
        h('button', { class: 'btn ghost', onClick: () => { ui.onboardStep--; render(); } }, 'Back'),
        h('button', { class: 'btn primary', onClick: () => api.updateSettings({ onboarded: true, launchAtLogin: state.packaged && ui.onboardLogin }) }, 'Start using Shift Tect')),
    ],
  ];

  root.replaceChildren(h('div', { class: 'ob-card' }, ...steps[step]().flat(Infinity), dots));
}

// The Accessibility grant happens in System Settings, so re-check while the onboarding screen is up.
setInterval(() => {
  if (state && !state.settings.onboarded && !state.demo && ui.onboardStep === 1) {
    api.getState().then((s) => { const changed = s.accessibility !== state.accessibility; state = s; if (changed) render(); });
  }
}, 1500);

// ---------------------------------------------------------------- settings

const HOTKEYS = [
  ['smart', 'Smart transform', 'Converts the selection with its default transform (★) and pastes it back'],
  ['palette', 'Transform palette', 'Choose any transform for the selection, with a live preview'],
  ['radial', 'Vault radial', 'Opens the active vault at your cursor'],
  ['history', 'Open Shift Tect', 'Shows this window'],
];

function setting(label, hint, control, error) {
  return h('div', { class: 'setting' },
    h('div', { class: 'label' }, label, hint ? h('small', null, hint) : null, error ? h('div', { class: 'field-error' }, error) : null),
    control);
}

function toggle(on, onChange) {
  return h('button', { class: `toggle${on ? ' on' : ''}`, onClick: () => onChange(!on) });
}

function viewSettings() {
  const s = state.settings;
  const set = (patch) => api.updateSettings(patch);
  const select = (value, options, onChange) =>
    h('select', { class: 'input', onChange: (e) => onChange(e.target.value) },
      options.map(([v, label]) => h('option', { value: v, selected: String(v) === String(value) }, label)));

  const excluded = h('textarea', { class: 'input', rows: 4, 'data-fk': 'excluded', onChange: (e) => set({ excludedApps: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) }) });
  excluded.value = s.excludedApps.join('\n');

  return [
    head('Settings', null),
    h('div', { class: 'view-body' }, h('div', { class: 'settings' },
      h('div', { class: 'group' }, h('h2', null, 'General'), h('div', { class: 'group-box' },
        setting('Start Shift Tect when I log in', state.packaged ? 'Runs quietly in the menu bar' : 'Available in the installed app (not when run from source)',
          toggle(s.launchAtLogin && state.packaged, (v) => state.packaged && set({ launchAtLogin: v }))))),

      h('div', { class: 'group' }, h('h2', null, 'Hotkeys'), h('div', { class: 'group-box' },
        HOTKEYS.map(([key, label, hint]) => setting(label, hint,
          h('input', {
            class: `input hotkey${ui.recording === key ? ' recording' : ''}`,
            readOnly: true,
            value: ui.recording === key ? 'Press keys… (Esc to cancel)' : s.hotkeys[key] || 'Not set',
            onClick: () => { ui.recording = key; render(); },
          }),
          state.hotkeyErrors[key])))),

      h('div', { class: 'group' }, h('h2', null, 'Transforms'), h('div', { class: 'group-box' },
        setting('Tailwind color utility', 'Prefix for hex → Tailwind (bg-blue-500, text-blue-500…)',
          select(s.tailwindPrefix, ['bg', 'text', 'border', 'fill', 'stroke', 'ring', 'from', 'to'].map((p) => [p, `${p}-*`]), (v) => set({ tailwindPrefix: v }))),
        setting('React component name', 'Used by SVG → React component',
          h('input', { class: 'input', value: s.componentName, 'data-fk': 'component-name', onChange: (e) => set({ componentName: e.target.value.trim() || 'Icon' }) })))),

      h('div', { class: 'group' }, h('h2', null, 'Clipboard'), h('div', { class: 'group-box' },
        setting('Watch the clipboard', 'Record and detect everything you copy', toggle(!s.paused, (on) => set({ paused: !on }))),
        setting('Restore clipboard after in-place paste', 'Your previous clipboard comes back after a hotkey transform', toggle(s.restoreClipboard, (v) => set({ restoreClipboard: v }))),
        setting('Paste delay', 'How long to wait before restoring your clipboard. Raise it if a slow app (Slack, Xcode) pastes your old clipboard instead of the result',
          select(s.pasteDelayMs, [[250, '250 ms'], [350, '350 ms (default)'], [500, '500 ms'], [750, '750 ms']], (v) => set({ pasteDelayMs: Number(v) }))),
        setting('Show a toast when a context rule fires', null, toggle(s.notifyAutoRules, (v) => set({ notifyAutoRules: v }))),
        setting('History size', 'Pinned clips are never removed', select(s.historyLimit, [[50, '50 clips'], [100, '100 clips'], [200, '200 clips'], [500, '500 clips']], (v) => set({ historyLimit: Number(v) }))),
        setting('Check interval', 'How often Shift Tect looks at the clipboard', select(s.pollMs, [[250, '250 ms'], [500, '500 ms'], [1000, '1 s']], (v) => set({ pollMs: Number(v) }))))),

      h('div', { class: 'group' }, h('h2', null, 'Privacy'), h('div', { class: 'group-box' },
        setting('Ignored apps', 'Copies from these apps are never recorded (one per line). Password-manager copies marked as concealed are always skipped.', excluded))),

      h('div', { class: 'group' }, h('h2', null, 'Permissions'), h('div', { class: 'group-box' },
        setting('Accessibility', state.accessibility
          ? 'Granted. Shift Tect can copy your selection and paste results in place.'
          : 'Needed to send ⌘C/⌘V to other apps. Without it, results are left on the clipboard for you to paste.',
        state.accessibility ? h('span', { class: 'badge', style: { '--type': 'var(--ok)' } }, 'Granted') : h('button', { class: 'btn sm primary', onClick: () => api.requestAccessibility() }, 'Grant…')))),
    )),
  ];
}

const KEY_NAMES = { Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };

function accelFromEvent(e) {
  let key = null;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
  else if (/^F\d{1,2}$/.test(e.code)) key = e.code;
  else if (KEY_NAMES[e.code]) key = KEY_NAMES[e.code];
  if (!key) return null;
  const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Command'].filter(Boolean);
  if (!mods.length && !/^F\d/.test(key)) return null;
  return [...mods, key].join('+');
}

// ---------------------------------------------------------------- keyboard

window.addEventListener('keydown', (e) => {
  if (ui.recording) {
    e.preventDefault();
    if (e.key === 'Escape') { ui.recording = null; render(); return; }
    const accel = accelFromEvent(e);
    if (!accel) return;
    const name = ui.recording;
    ui.recording = null;
    api.updateSettings({ hotkeys: { [name]: accel } });
    return;
  }
  if (ui.view !== 'history') return;
  const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
  if (typing) return;
  const items = filteredHistory();
  const i = items.findIndex((x) => x.id === ui.selectedId);
  if (e.key === 'ArrowDown' && i < items.length - 1) { e.preventDefault(); select(items[i + 1].id); }
  else if (e.key === 'ArrowUp' && i > 0) { e.preventDefault(); select(items[i - 1].id); }
  else if (e.key === 'Enter' && items[i]) api.copyItem(items[i].id);
  else if ((e.key === 'Backspace' || e.key === 'Delete') && items[i]) api.deleteItem(items[i].id);
  else if (e.key === '/' ) { e.preventDefault(); document.querySelector('[data-fk="search"]')?.focus(); }
});

// ---------------------------------------------------------------- boot

const transformSettingsKey = (s) => `${s.settings.tailwindPrefix}|${s.settings.componentName}`;

api.onState((s) => {
  if (state && transformSettingsKey(state) !== transformSettingsKey(s)) ui.cache.clear();
  state = s;
  render();
});

api.onNav((view) => go(view));

api.onView((view) => {
  if (view.startsWith('onboard-')) {
    ui.onboardStep = Number(view.slice('onboard-'.length));
  } else if (view === 'history-json') {
    ui.view = 'history';
    const json = state.history.find((i) => i.type === 'json');
    if (json) { ui.selectedId = json.id; ui.transformId = 'json.toTypeScript'; }
  } else {
    ui.view = view;
    if (view === 'history') ui.selectedId = (state.history.find((i) => i.autoApplied) || state.history[0] || {}).id;
  }
  render();
});

api.getState().then((s) => {
  state = s;
  render();
});

setInterval(render, 60000); // keep relative times fresh
