'use strict';

const api = window.shift;
const NS = 'http://www.w3.org/2000/svg';
const SLOTS = 8;
const R_OUT = 200;
const R_IN = 84;
const R_LABEL = 143;

let data = null;
let hot = -1;

function svg(tag, attrs = {}, text) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

const polar = (r, deg) => {
  const a = (deg * Math.PI) / 180;
  return [r * Math.cos(a), r * Math.sin(a)];
};

function wedgePath(i) {
  const start = i * 45 - 90 - 22.5;
  const end = start + 45;
  const [x1, y1] = polar(R_OUT, start), [x2, y2] = polar(R_OUT, end);
  const [x3, y3] = polar(R_IN, end), [x4, y4] = polar(R_IN, start);
  return `M${x1} ${y1} A${R_OUT} ${R_OUT} 0 0 1 ${x2} ${y2} L${x3} ${y3} A${R_IN} ${R_IN} 0 0 0 ${x4} ${y4}Z`;
}

function truncate(s, n) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function render() {
  const ring = document.getElementById('ring');
  const nodes = [svg('circle', { class: 'ring', r: R_OUT })];
  const snippets = data.vault.snippets;

  for (let i = 0; i < SLOTS; i++) {
    const s = snippets[i];
    const path = svg('path', { class: `wedge${i === hot ? ' hot' : ''}${s ? '' : ' empty'}`, d: wedgePath(i) });
    if (s) path.addEventListener('click', () => choose(i));
    nodes.push(path);
    const [x, y] = polar(R_LABEL, i * 45 - 90);
    const hotText = i === hot ? ' hot-text' : '';
    nodes.push(svg('text', { class: `num${hotText}`, x, y: y - 9 }, String(i + 1)));
    nodes.push(svg('text', { class: `name${s ? '' : ' dim'}${hotText}`, x, y: y + 8 }, s ? truncate(s.name, 16) : 'empty'));
  }
  const hub = svg('circle', { class: 'hub', r: R_IN - 6 });
  hub.addEventListener('click', () => api.radialCancel());
  nodes.push(hub);
  ring.replaceChildren(...nodes);

  const center = document.getElementById('center');
  const s = snippets[hot];
  const vault = document.createElement('div');
  vault.className = 'vault';
  vault.textContent = truncate(data.vault.name, 20);
  const meta = document.createElement('div');
  meta.className = 'meta';
  meta.textContent = data.count > 1 ? `⇥ vault ${data.index + 1}/${data.count} · esc` : '1–8 · esc';
  const parts = [vault, meta];
  if (s) {
    const pre = document.createElement('pre');
    pre.textContent = s.preview;
    parts.push(pre);
  }
  center.replaceChildren(...parts);
}

function choose(i) {
  const s = data && data.vault.snippets[i];
  if (s) api.radialChoose(s.id);
}

async function cycle(dir) {
  data = await api.radialCycle(dir);
  hot = -1;
  render();
}

document.addEventListener('mousemove', (e) => {
  if (!data) return;
  const rect = document.getElementById('ring').getBoundingClientRect();
  const scale = rect.width / 420;
  const dx = (e.clientX - (rect.left + rect.width / 2)) / scale;
  const dy = (e.clientY - (rect.top + rect.height / 2)) / scale;
  const dist = Math.hypot(dx, dy);
  let next = -1;
  if (dist > R_IN - 6 && dist < R_OUT + 20) {
    const deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90 + 22.5;
    next = Math.floor((((deg % 360) + 360) % 360) / 45);
    if (!data.vault.snippets[next]) next = -1;
  }
  if (next !== hot) {
    hot = next;
    render();
  }
});

window.addEventListener('keydown', (e) => {
  if (!data) return;
  if (e.key === 'Escape') { e.preventDefault(); api.radialCancel(); }
  else if (e.key === 'Tab') { e.preventDefault(); cycle(e.shiftKey ? -1 : 1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); cycle(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); cycle(-1); }
  else if (/^[1-8]$/.test(e.key)) { e.preventDefault(); choose(Number(e.key) - 1); }
  else if (e.key === 'Enter' && hot >= 0) { e.preventDefault(); choose(hot); }
});

api.onRadialOpen((payload) => {
  data = payload;
  hot = -1;
  render();
});
