'use strict';

// ---------- CSV / TSV ----------

function detectDelimiter(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 5);
  let best = ',', bestScore = 0;
  for (const d of [',', '\t', ';', '|']) {
    const counts = lines.map((l) => parseCsv(l, d)[0].length);
    const consistent = counts.every((c) => c === counts[0]);
    if (consistent && counts[0] > 1 && counts[0] > bestScore) {
      best = d;
      bestScore = counts[0];
    }
  }
  return best;
}

/** RFC 4180-ish parser: quoted fields, escaped quotes, newlines inside quotes. */
function parseCsv(text, delimiter = ',') {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

function coerce(v) {
  if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(v)) return Number(v);
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === '' || v === 'null') return null;
  return v;
}

function csvToObjects(text) {
  const rows = parseCsv(text.trim(), detectDelimiter(text));
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), coerce((r[i] ?? '').trim())])));
}

const csvToJson = (text) => JSON.stringify(csvToObjects(text), null, 2);

const mdCell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, '<br>');

function rowsToMarkdown(header, rows) {
  return [
    `| ${header.map(mdCell).join(' | ')} |`,
    `| ${header.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${header.map((_, i) => mdCell(r[i])).join(' | ')} |`),
  ].join('\n');
}

function csvToMarkdown(text) {
  const [header, ...body] = parseCsv(text.trim(), detectDelimiter(text));
  return rowsToMarkdown(header, body);
}

function objectsHeader(arr) {
  const keys = [];
  for (const o of arr) for (const k of Object.keys(o)) if (!keys.includes(k)) keys.push(k);
  return keys;
}

function asObjectArray(input) {
  const v = typeof input === 'string' ? JSON.parse(input) : input;
  const arr = Array.isArray(v) ? v : [v];
  if (!arr.every((o) => o && typeof o === 'object' && !Array.isArray(o))) {
    throw new Error('Expected an array of objects');
  }
  return arr;
}

const cellText = (v) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v);

function jsonToCsv(input) {
  const arr = asObjectArray(input);
  const header = objectsHeader(arr);
  const esc = (v) => {
    const s = String(cellText(v) ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [header.map(esc).join(','), ...arr.map((o) => header.map((k) => esc(o[k])).join(','))].join('\n');
}

function jsonToMarkdown(input) {
  const arr = asObjectArray(input);
  const header = objectsHeader(arr);
  return rowsToMarkdown(header, arr.map((o) => header.map((k) => cellText(o[k]))));
}

// ---------- JWT ----------

const b64urlDecode = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');

function jwtParts(token) {
  const [h, p] = token.trim().split('.');
  return { header: JSON.parse(b64urlDecode(h)), payload: JSON.parse(b64urlDecode(p)) };
}

function relative(ms) {
  const abs = Math.abs(ms);
  const units = [['d', 86400000], ['h', 3600000], ['m', 60000], ['s', 1000]];
  const [u, size] = units.find(([, sz]) => abs >= sz) || units[3];
  return `${Math.round(abs / size)}${u}`;
}

function jwtDecode(token, { now = Date.now() } = {}) {
  const { header, payload } = jwtParts(token);
  const notes = [];
  for (const claim of ['iat', 'nbf', 'exp']) {
    if (typeof payload[claim] !== 'number') continue;
    const ms = payload[claim] * 1000;
    const iso = new Date(ms).toISOString();
    let note = `// ${claim}: ${iso}`;
    if (claim === 'exp') note += ms < now ? ` (expired ${relative(now - ms)} ago)` : ` (expires in ${relative(ms - now)})`;
    notes.push(note);
  }
  return [
    '// Header',
    JSON.stringify(header, null, 2),
    '',
    '// Payload',
    JSON.stringify(payload, null, 2),
    ...(notes.length ? ['', ...notes] : []),
    '',
    '// Signature not verified',
  ].join('\n');
}

// ---------- URL / Base64 ----------

function urlDecode(s) {
  return decodeURIComponent(s.trim().replace(/\+/g, ' '));
}

function urlToJson(s) {
  const u = new URL(s.trim());
  const params = {};
  for (const [k, v] of u.searchParams) {
    if (k in params) params[k] = [].concat(params[k], v);
    else params[k] = v;
  }
  return JSON.stringify({ origin: u.origin, pathname: u.pathname, params, hash: u.hash || undefined }, null, 2);
}

const base64Decode = (s) => Buffer.from(s.trim(), 'base64').toString('utf8');
const base64Encode = (s) => Buffer.from(s, 'utf8').toString('base64');

// ---------- Images ({ dataUrl, width, height }) ----------

const imageToDataUri = (img) => img.dataUrl;
const imageToImgTag = (img, { alt = '' } = {}) =>
  `<img src="${img.dataUrl}" width="${img.width}" height="${img.height}" alt="${alt}" />`;
const imageToCssBackground = (img) =>
  `background-image: url("${img.dataUrl}");\nbackground-size: ${img.width}px ${img.height}px;`;

module.exports = {
  parseCsv,
  detectDelimiter,
  csvToObjects,
  csvToJson,
  csvToMarkdown,
  jsonToCsv,
  jsonToMarkdown,
  jwtParts,
  jwtDecode,
  urlDecode,
  urlToJson,
  base64Decode,
  base64Encode,
  imageToDataUri,
  imageToImgTag,
  imageToCssBackground,
};
