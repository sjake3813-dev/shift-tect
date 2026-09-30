'use strict';

const api = window.shift;
const $ = (id) => document.getElementById(id);

let data = null;
let filtered = [];
let index = 0;
let previewSeq = 0;
const previews = new Map();

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function renderSource() {
  const src = $('src');
  const badge = el('span', 'badge', data.typeLabel);
  badge.style.setProperty('--type', `var(--t-${data.type})`);
  const from = el('span', 'from', data.source === 'selection' ? 'from selection' : 'from clipboard');
  const parts = [badge, from];
  if (data.image) {
    const img = el('img');
    img.src = data.image;
    parts.push(img);
  } else {
    parts.push(el('span', 'snip', data.preview.replace(/\s+/g, ' ').trim()));
  }
  src.replaceChildren(...parts);
}

function renderList() {
  const q = $('search').value.trim().toLowerCase();
  filtered = data.transforms.filter((t) => !q || t.label.toLowerCase().includes(q) || t.id.toLowerCase().includes(q));
  index = Math.min(index, Math.max(0, filtered.length - 1));
  $('list').replaceChildren(
    ...(filtered.length
      ? filtered.map((t, i) => {
        const b = el('button', `item${i === index ? ' sel' : ''}`);
        b.append(el('span', 'n', i < 9 ? String(i + 1) : ''), el('span', null, t.label));
        b.addEventListener('mouseenter', () => { index = i; renderList(); });
        b.addEventListener('click', () => choose(i));
        return b;
      })
      : [el('div', 'none', 'No matching transform')]),
  );
  $('list').children[index]?.scrollIntoView({ block: 'nearest' });
  renderPreview();
}

async function renderPreview() {
  const t = filtered[index];
  const box = $('preview');
  if (!t) return box.replaceChildren();
  if (!previews.has(t.id)) {
    const seq = ++previewSeq;
    box.replaceChildren(el('pre', null, '…'));
    const res = await api.palettePreview(t.id);
    previews.set(t.id, res);
    if (seq !== previewSeq) return;
  }
  const res = previews.get(t.id);
  const out = res.error ? el('div', 'err', res.error) : el('pre', null, res.output.length > 8000 ? `${res.output.slice(0, 8000)}\n…` : res.output);
  box.replaceChildren(out);
}

function renderFoot() {
  const hint = (k, label) => {
    const s = el('span');
    s.append(el('span', 'kbd', k), ` ${label}`);
    return s;
  };
  const parts = [hint('↑↓', 'select'), hint('⏎', data.accessibility ? 'paste' : 'copy'), hint('⌘S', 'save to vault'), hint('esc', 'cancel')];
  if (!data.accessibility) {
    const warn = el('span', 'warn', 'Copy only');
    warn.title = 'Grant Accessibility so Shift Tect can paste in place';
    parts.push(warn);
  }
  $('foot').replaceChildren(...parts);
}

async function choose(i) {
  const t = filtered[i];
  if (!t) return;
  const res = previews.get(t.id);
  if (res && res.error) return;
  await api.paletteChoose(t.id);
}

window.addEventListener('keydown', (e) => {
  if (!data) return;
  if (e.key === 'Escape') { e.preventDefault(); api.paletteCancel(); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); index = Math.min(filtered.length - 1, index + 1); renderList(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); index = Math.max(0, index - 1); renderList(); }
  else if (e.key === 'Enter') { e.preventDefault(); choose(index); }
  else if (e.metaKey && e.key.toLowerCase() === 's') { e.preventDefault(); api.paletteSaveToVault(); }
  else if (/^[1-9]$/.test(e.key) && !$('search').value) { e.preventDefault(); choose(Number(e.key) - 1); }
});

$('search').addEventListener('input', () => { index = 0; renderList(); });

api.onPaletteOpen((payload) => {
  data = payload;
  previews.clear();
  index = 0;
  $('search').value = '';
  renderSource();
  renderList();
  renderFoot();
  $('search').focus();
});
