'use strict';

const ATTR_RENAMES = {
  class: 'className', for: 'htmlFor', tabindex: 'tabIndex', readonly: 'readOnly', maxlength: 'maxLength',
  minlength: 'minLength', colspan: 'colSpan', rowspan: 'rowSpan', contenteditable: 'contentEditable',
  crossorigin: 'crossOrigin', autocomplete: 'autoComplete', autofocus: 'autoFocus', autoplay: 'autoPlay',
  enctype: 'encType', srcset: 'srcSet', usemap: 'useMap', frameborder: 'frameBorder',
  allowfullscreen: 'allowFullScreen', cellpadding: 'cellPadding', cellspacing: 'cellSpacing',
  novalidate: 'noValidate', spellcheck: 'spellCheck', datetime: 'dateTime', accesskey: 'accessKey',
  inputmode: 'inputMode', charset: 'charSet', 'http-equiv': 'httpEquiv', formaction: 'formAction',
  playsinline: 'playsInline', referrerpolicy: 'referrerPolicy', srcdoc: 'srcDoc',
  'xlink:href': 'xlinkHref', 'xml:space': 'xmlSpace', 'xml:lang': 'xmlLang', 'xmlns:xlink': 'xmlnsXlink',
};

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
]);

const TOKEN_RE =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<![^>]*>|<\/?[A-Za-z][\w:.-]*(?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?>|[^<]+|</g;

const ATTR_RE = /([^\s"'>/=]+)(?:\s*=\s*("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g;

const camel = (s) => s.replace(/[-:]([a-z])/g, (_, c) => c.toUpperCase());

function splitOutsideParens(s, sep) {
  const out = [];
  let depth = 0, quote = null, cur = '';
  for (const ch of s) {
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === sep && depth === 0) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function cssPropToJs(prop) {
  const p = prop.trim();
  if (p.startsWith('--')) return `'${p}'`;
  if (p.startsWith('-ms-')) return camel(p.slice(1));
  if (p.startsWith('-')) {
    const c = camel(p.slice(1));
    return c[0].toUpperCase() + c.slice(1);
  }
  return camel(p.toLowerCase());
}

const quoteJs = (v) => `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** Parse `a: b; c-d: e` into [[prop, value], ...]. */
function parseStyleDeclarations(style) {
  return splitOutsideParens(style, ';')
    .map((d) => {
      const i = d.indexOf(':');
      return i < 0 ? null : [d.slice(0, i).trim(), d.slice(i + 1).trim()];
    })
    .filter((d) => d && d[0] && d[1] !== '');
}

function styleToObjectLiteral(style) {
  const entries = parseStyleDeclarations(style).map(([p, v]) => `${cssPropToJs(p)}: ${quoteJs(v)}`);
  return `{ ${entries.join(', ')} }`;
}

function convertAttr(name, rawValue) {
  const lower = name.toLowerCase();
  if (/^on[a-z]+$/.test(lower)) return null; // inline handlers can't carry over as strings
  let value = rawValue;
  if (value !== undefined && !/^["']/.test(value)) value = `"${value}"`;

  if (lower === 'style' && value !== undefined) {
    return `style={${styleToObjectLiteral(value.slice(1, -1))}}`;
  }
  let jsxName;
  if (ATTR_RENAMES[lower]) jsxName = ATTR_RENAMES[lower];
  else if (lower.startsWith('data-') || lower.startsWith('aria-')) jsxName = lower;
  else if (/[-:]/.test(name)) jsxName = camel(name);
  else jsxName = name;
  return value === undefined ? jsxName : `${jsxName}=${value}`;
}

function convertTag(tag) {
  if (tag.startsWith('</')) return { text: tag.replace(/\s+>$/, '>'), name: tag.slice(2, -1).trim().toLowerCase(), closing: true };
  const nameMatch = tag.match(/^<([A-Za-z][\w:.-]*)/);
  const name = nameMatch[1];
  let body = tag.slice(nameMatch[0].length).replace(/\/?>$/, '');
  const selfClosing = /\/>$/.test(tag) || VOID_TAGS.has(name.toLowerCase());
  const attrs = [];
  ATTR_RE.lastIndex = 0;
  let m;
  while ((m = ATTR_RE.exec(body))) {
    const converted = convertAttr(m[1], m[2]);
    if (converted) attrs.push(converted);
  }
  const text = `<${name}${attrs.length ? ' ' + attrs.join(' ') : ''}${selfClosing ? ' />' : '>'}`;
  return { text, name: name.toLowerCase(), selfClosing, closing: false };
}

const escapeText = (t) => t.replace(/[{}]/g, (c) => `{'${c}'}`);
const rawBlock = (t) => (t.trim() ? `{\`${t.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${')}\`}` : t);

/** HTML or SVG markup → JSX markup. */
function markupToJsx(input) {
  let out = '';
  let rawParent = null; // inside <style>/<script>, text is emitted as a template literal
  TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TOKEN_RE.exec(input))) {
    const tok = m[0];
    if (tok.startsWith('<!--') || tok.startsWith('<?') || /^<!(?!\[CDATA)/.test(tok)) continue;
    if (tok.startsWith('<![CDATA[')) {
      out += rawBlock(m[1]);
      continue;
    }
    if (tok.startsWith('<') && tok.length > 1) {
      const t = convertTag(tok);
      if (t.closing && t.name === rawParent) rawParent = null;
      else if (!t.closing && !t.selfClosing && (t.name === 'style' || t.name === 'script')) rawParent = t.name;
      if (t.closing && VOID_TAGS.has(t.name)) continue; // `</br>` style closers
      out += t.text;
      continue;
    }
    out += rawParent ? rawBlock(tok) : escapeText(tok);
  }
  return out.trim();
}

/** Strip whitespace-only text between tags and comments. */
function minifyMarkup(input) {
  return input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?xml[\s\S]*?\?>/g, '')
    .replace(/>\s+</g, '><')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function componentName(name) {
  const cleaned = String(name || 'Icon').replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : ''));
  const n = cleaned[0].toUpperCase() + cleaned.slice(1);
  return /^[0-9]/.test(n) ? `Icon${n}` : n;
}

/** SVG → typed React component that forwards props to the root <svg>. */
function svgToReactComponent(input, { name = 'Icon' } = {}) {
  let jsx = markupToJsx(input);
  jsx = jsx.replace(/<svg\b([^>]*?)(\s*\/?)>/, (full, attrs, slash) => `<svg${attrs} {...props}${slash}>`);
  const indented = jsx.split('\n').map((l) => `    ${l}`).join('\n');
  const comp = componentName(name);
  return [
    "import type { SVGProps } from 'react';",
    '',
    `export default function ${comp}(props: SVGProps<SVGSVGElement>) {`,
    '  return (',
    indented,
    '  );',
    '}',
    '',
  ].join('\n');
}

/** SVG → CSS `url("data:image/svg+xml,...")` (URL-encoded, not base64, so it stays small). */
function svgToDataUri(input) {
  const min = minifyMarkup(input).replace(/"/g, "'");
  const encoded = min.replace(/[\r\n%#()<>?[\\\]^`{|}]/g, encodeURIComponent);
  return `url("data:image/svg+xml,${encoded}")`;
}

module.exports = {
  markupToJsx,
  minifyMarkup,
  svgToReactComponent,
  svgToDataUri,
  styleToObjectLiteral,
  parseStyleDeclarations,
  cssPropToJs,
  splitOutsideParens,
};
