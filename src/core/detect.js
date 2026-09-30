'use strict';

const { parseColor } = require('./color');
const { extractDeclarations } = require('./css');
const { parseCsv, detectDelimiter, jwtParts } = require('./data');

const TYPE_LABELS = {
  json: 'JSON',
  svg: 'SVG',
  html: 'HTML',
  color: 'Color',
  css: 'CSS',
  csv: 'CSV',
  jwt: 'JWT',
  url: 'URL',
  base64: 'Base64',
  identifier: 'Identifier',
  text: 'Text',
  image: 'Image',
};

// The XML declaration and comment bodies use `(?:(?!end)[\s\S])*` instead of lazy `[\s\S]*?`: a body can then
// only end at its own terminator, so a run of comments can't be split in exponentially many ways on failure.
const SVG_RE = /^\s*(?:<\?xml(?:(?!\?>)[\s\S])*\?>\s*)?(?:<!--(?:(?!-->)[\s\S])*-->\s*)*(?:<!DOCTYPE[^>]*>\s*)?<svg[\s>][\s\S]*<\/svg>\s*$/i;
const HTML_RE = /^\s*<([a-z][\w-]*)(\s[^>]*)?>[\s\S]*<\/\1>\s*$|^\s*<([a-z][\w-]*)(\s[^>]*)?\/>\s*$/i;
const JWT_RE = /^[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*$/;
const URL_RE = /^https?:\/\/[^\s]+$/i;
const COLOR_FN_RE = /^(#[0-9a-f]{3,8}|(rgba?|hsla?)\([^)]*\));?$/i;
const IDENT_RE = /^[A-Za-z][A-Za-z0-9]*([ _-][A-Za-z0-9]+)*$|^[a-z]+([A-Z][a-z0-9]*)+$/;

function isJson(s) {
  if (!/^[[{]/.test(s)) return false;
  try {
    const v = JSON.parse(s);
    return v !== null && typeof v === 'object';
  } catch {
    return false;
  }
}

function isJwt(s) {
  if (!JWT_RE.test(s)) return false;
  try {
    const { header } = jwtParts(s);
    return typeof header.alg === 'string';
  } catch {
    return false;
  }
}

function isCss(s) {
  const clean = s.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  if (!/:/.test(clean)) return false;
  // A single rule block, or declarations ending in ';'.
  const rule = /^[^{}]+\{[^{}]*\}$/.test(clean);
  if (!rule && !/;\s*$/.test(clean)) return false;
  const decls = extractDeclarations(clean);
  if (!decls.length) return false;
  return decls.every(([p]) => /^(--)?-?[a-z][a-z0-9-]*$/i.test(p));
}

function isCsv(s) {
  const lines = s.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return false;
  const d = detectDelimiter(s);
  const rows = parseCsv(s.trim(), d);
  if (rows.length < 2) return false;
  const width = rows[0].length;
  return width >= 2 && rows.every((r) => r.length === width);
}

function isBase64(s) {
  if (s.length < 16 || s.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(s)) return false;
  if (!/[0-9+/=]/.test(s) && !/[a-z][A-Z]|[A-Z][a-z]{0,2}[A-Z]/.test(s)) return false;
  const decoded = Buffer.from(s, 'base64').toString('utf8');
  const printable = decoded.replace(/[^\x20-\x7e\n\r\t]/g, '').length / decoded.length;
  return printable > 0.9;
}

/**
 * Classify clipboard text.
 * @returns {{ type: string, label: string } | null}
 */
function detect(input) {
  if (typeof input !== 'string') return null;
  const s = input.trim();
  if (!s) return null;
  const single = !s.includes('\n');

  let type = 'text';
  if (single && COLOR_FN_RE.test(s) && parseColor(s)) type = 'color';
  else if (SVG_RE.test(s)) type = 'svg';
  else if (single && isJwt(s)) type = 'jwt';
  else if (isJson(s)) type = 'json';
  else if (single && URL_RE.test(s)) type = 'url';
  else if (HTML_RE.test(s)) type = 'html';
  else if (isCss(s)) type = 'css';
  else if (isCsv(s)) type = 'csv';
  else if (single && isBase64(s)) type = 'base64';
  else if (s.length <= 80 && s.split('\n').every((l) => !l.trim() || IDENT_RE.test(l.trim()))) type = 'identifier';

  return { type, label: TYPE_LABELS[type] };
}

module.exports = { detect, TYPE_LABELS };
