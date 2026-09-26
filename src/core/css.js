'use strict';

const { parseColor, toTailwindBest } = require('./color');
const { parseStyleDeclarations, cssPropToJs, splitOutsideParens } = require('./markup-jsx');

const SPACING = new Set([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 72, 80, 96]);
const FONT_SIZES = { 12: 'xs', 14: 'sm', 16: 'base', 18: 'lg', 20: 'xl', 24: '2xl', 30: '3xl', 36: '4xl', 48: '5xl', 60: '6xl', 72: '7xl', 96: '8xl', 128: '9xl' };
const FONT_WEIGHTS = { 100: 'thin', 200: 'extralight', 300: 'light', 400: 'normal', 500: 'medium', 600: 'semibold', 700: 'bold', 800: 'extrabold', 900: 'black', normal: 'normal', bold: 'bold' };
const RADII = { 0: 'none', 2: 'sm', 4: '', 6: 'md', 8: 'lg', 12: 'xl', 16: '2xl', 24: '3xl' };
const LEADING = { 1: 'none', 1.25: 'tight', 1.375: 'snug', 1.5: 'normal', 1.625: 'relaxed', 2: 'loose' };
const FRACTIONS = { '100%': 'full', '50%': '1/2', '33.333333%': '1/3', '66.666667%': '2/3', '25%': '1/4', '75%': '3/4', '20%': '1/5', '40%': '2/5', '60%': '3/5', '80%': '4/5' };

const arb = (v) => `[${v.trim().replace(/\s+/g, '_')}]`;

/** CSS length → px number, or null if not a px/rem/0 length. */
function toPx(v) {
  const s = v.trim();
  if (s === '0') return 0;
  let m = s.match(/^(-?\d*\.?\d+)px$/);
  if (m) return parseFloat(m[1]);
  m = s.match(/^(-?\d*\.?\d+)r?em$/);
  if (m) return parseFloat(m[1]) * 16;
  return null;
}

/** Tailwind spacing token for a length (`4`, `px`, `[13px]`), with sign. */
function spacing(v) {
  const s = v.trim();
  if (s === 'auto') return { neg: false, token: 'auto' };
  const px = toPx(s);
  if (px === null) return { neg: false, token: arb(s) };
  const neg = px < 0;
  const abs = Math.abs(px);
  if (abs === 1) return { neg, token: 'px' };
  const n = abs / 4;
  return { neg, token: SPACING.has(n) ? String(n) : arb(neg ? s.slice(1) : s) };
}

const spaceClass = (prefix, v) => {
  const { neg, token } = spacing(v);
  return `${neg ? '-' : ''}${prefix}-${token}`;
};

function boxShorthand(prefix, value) {
  const parts = splitOutsideParens(value.trim(), ' ').filter(Boolean);
  const [t, r = t, b = t, l = r] = parts;
  if (parts.length === 1) return [spaceClass(prefix, t)];
  if (t === b && r === l) return [spaceClass(`${prefix}y`, t), spaceClass(`${prefix}x`, r)];
  if (r === l) return [spaceClass(`${prefix}t`, t), spaceClass(`${prefix}x`, r), spaceClass(`${prefix}b`, b)];
  return [spaceClass(`${prefix}t`, t), spaceClass(`${prefix}r`, r), spaceClass(`${prefix}b`, b), spaceClass(`${prefix}l`, l)];
}

function colorClass(prefix, v) {
  const s = v.trim().toLowerCase();
  if (s === 'currentcolor') return `${prefix}-current`;
  if (s === 'inherit') return `${prefix}-inherit`;
  if (s === 'transparent') return `${prefix}-transparent`;
  const c = parseColor(s);
  return c ? toTailwindBest(c, prefix) : `${prefix}-${arb(v)}`;
}

function sizeClass(prefix, v, axis) {
  const s = v.trim();
  const keywords = { auto: 'auto', 'fit-content': 'fit', 'min-content': 'min', 'max-content': 'max' };
  if (keywords[s]) return `${prefix}-${keywords[s]}`;
  if (FRACTIONS[s]) return `${prefix}-${FRACTIONS[s]}`;
  if ((axis === 'w' && s === '100vw') || (axis === 'h' && s === '100vh')) return `${prefix}-screen`;
  return spaceClass(prefix, s);
}

const KEYWORD_MAPS = {
  display: { flex: 'flex', grid: 'grid', block: 'block', 'inline-block': 'inline-block', inline: 'inline', none: 'hidden', 'inline-flex': 'inline-flex', 'inline-grid': 'inline-grid', contents: 'contents', table: 'table' },
  position: { static: 'static', relative: 'relative', absolute: 'absolute', fixed: 'fixed', sticky: 'sticky' },
  'flex-direction': { row: 'flex-row', column: 'flex-col', 'row-reverse': 'flex-row-reverse', 'column-reverse': 'flex-col-reverse' },
  'flex-wrap': { wrap: 'flex-wrap', nowrap: 'flex-nowrap', 'wrap-reverse': 'flex-wrap-reverse' },
  'justify-content': { 'flex-start': 'justify-start', start: 'justify-start', 'flex-end': 'justify-end', end: 'justify-end', center: 'justify-center', 'space-between': 'justify-between', 'space-around': 'justify-around', 'space-evenly': 'justify-evenly' },
  'align-items': { 'flex-start': 'items-start', start: 'items-start', 'flex-end': 'items-end', end: 'items-end', center: 'items-center', baseline: 'items-baseline', stretch: 'items-stretch' },
  'align-self': { auto: 'self-auto', 'flex-start': 'self-start', 'flex-end': 'self-end', center: 'self-center', stretch: 'self-stretch', baseline: 'self-baseline' },
  flex: { 1: 'flex-1', '1 1 0%': 'flex-1', auto: 'flex-auto', '1 1 auto': 'flex-auto', none: 'flex-none', initial: 'flex-initial' },
  'flex-grow': { 1: 'grow', 0: 'grow-0' },
  'flex-shrink': { 1: 'shrink', 0: 'shrink-0' },
  'text-align': { left: 'text-left', center: 'text-center', right: 'text-right', justify: 'text-justify', start: 'text-start', end: 'text-end' },
  'text-transform': { uppercase: 'uppercase', lowercase: 'lowercase', capitalize: 'capitalize', none: 'normal-case' },
  'text-decoration': { underline: 'underline', 'line-through': 'line-through', none: 'no-underline', overline: 'overline' },
  'text-decoration-line': { underline: 'underline', 'line-through': 'line-through', none: 'no-underline', overline: 'overline' },
  'font-style': { italic: 'italic', normal: 'not-italic' },
  'white-space': { nowrap: 'whitespace-nowrap', normal: 'whitespace-normal', pre: 'whitespace-pre', 'pre-wrap': 'whitespace-pre-wrap', 'pre-line': 'whitespace-pre-line', 'break-spaces': 'whitespace-break-spaces' },
  'box-sizing': { 'border-box': 'box-border', 'content-box': 'box-content' },
  'object-fit': { cover: 'object-cover', contain: 'object-contain', fill: 'object-fill', none: 'object-none', 'scale-down': 'object-scale-down' },
  'border-style': { solid: 'border-solid', dashed: 'border-dashed', dotted: 'border-dotted', double: 'border-double', none: 'border-none', hidden: 'border-hidden' },
  'pointer-events': { none: 'pointer-events-none', auto: 'pointer-events-auto' },
  'user-select': { none: 'select-none', text: 'select-text', all: 'select-all', auto: 'select-auto' },
  visibility: { hidden: 'invisible', visible: 'visible', collapse: 'collapse' },
};

const OVERFLOW = ['auto', 'hidden', 'clip', 'visible', 'scroll'];

function borderWidthClass(prefix, v) {
  const px = toPx(v);
  if (px === 1) return prefix;
  if ([0, 2, 4, 8].includes(px)) return `${prefix}-${px}`;
  return `${prefix}-${arb(v)}`;
}

function declarationToClasses(prop, value) {
  const p = prop.toLowerCase();
  const v = value.trim();
  const lv = v.toLowerCase();

  if (KEYWORD_MAPS[p] && KEYWORD_MAPS[p][lv] !== undefined) return [KEYWORD_MAPS[p][lv]];

  switch (p) {
    case 'padding': return boxShorthand('p', v);
    case 'margin': return boxShorthand('m', v);
    case 'padding-top': case 'padding-right': case 'padding-bottom': case 'padding-left':
      return [spaceClass(`p${p[8]}`, v)];
    case 'margin-top': case 'margin-right': case 'margin-bottom': case 'margin-left':
      return [spaceClass(`m${p[7]}`, v)];
    case 'padding-inline': return [spaceClass('px', v)];
    case 'padding-block': return [spaceClass('py', v)];
    case 'margin-inline': return [spaceClass('mx', v)];
    case 'margin-block': return [spaceClass('my', v)];
    case 'gap': {
      const parts = v.split(/\s+/);
      return parts.length === 2 ? [spaceClass('gap-y', parts[0]), spaceClass('gap-x', parts[1])] : [spaceClass('gap', v)];
    }
    case 'row-gap': return [spaceClass('gap-y', v)];
    case 'column-gap': return [spaceClass('gap-x', v)];
    case 'width': return [sizeClass('w', v, 'w')];
    case 'height': return [sizeClass('h', v, 'h')];
    case 'min-width': return [sizeClass('min-w', v, 'w')];
    case 'min-height': return [sizeClass('min-h', v, 'h')];
    case 'max-width': return [v === 'none' ? 'max-w-none' : sizeClass('max-w', v, 'w')];
    case 'max-height': return [v === 'none' ? 'max-h-none' : sizeClass('max-h', v, 'h')];
    case 'top': case 'right': case 'bottom': case 'left': return [spaceClass(p, v)];
    case 'inset': return [spaceClass('inset', v)];
    case 'color': return [colorClass('text', v)];
    case 'background-color': return [colorClass('bg', v)];
    case 'background': return parseColor(v) || /^(transparent|currentcolor)$/i.test(v) ? [colorClass('bg', v)] : [`bg-${arb(v)}`];
    case 'border-color': return [colorClass('border', v)];
    case 'fill': return [colorClass('fill', v)];
    case 'stroke': return [colorClass('stroke', v)];
    case 'outline': if (lv === 'none') return ['outline-none']; break;
    case 'font-size': {
      const px = toPx(v);
      return [px !== null && FONT_SIZES[px] ? `text-${FONT_SIZES[px]}` : `text-${arb(v)}`];
    }
    case 'font-weight': return [FONT_WEIGHTS[lv] ? `font-${FONT_WEIGHTS[lv]}` : `font-${arb(v)}`];
    case 'line-height': {
      if (LEADING[v] !== undefined) return [`leading-${LEADING[v]}`];
      const px = toPx(v);
      if (px !== null && px >= 12 && px <= 40 && px % 4 === 0) return [`leading-${px / 4}`];
      return [`leading-${arb(v)}`];
    }
    case 'letter-spacing': return [lv === 'normal' || lv === '0' ? 'tracking-normal' : `tracking-${arb(v)}`];
    case 'border-radius': {
      if (lv === '50%' || lv === '9999px') return ['rounded-full'];
      const px = toPx(v);
      if (px !== null && RADII[px] !== undefined) return [RADII[px] ? `rounded-${RADII[px]}` : 'rounded'];
      return [`rounded-${arb(v)}`];
    }
    case 'border-width': return [borderWidthClass('border', v)];
    case 'border-top-width': case 'border-right-width': case 'border-bottom-width': case 'border-left-width':
      return [borderWidthClass(`border-${p[7]}`, v)];
    case 'border': case 'border-top': case 'border-right': case 'border-bottom': case 'border-left': {
      const prefix = p === 'border' ? 'border' : `border-${p[7]}`;
      if (lv === 'none' || lv === '0') return [`${prefix}-0`];
      const out = [];
      for (const part of splitOutsideParens(v, ' ').filter(Boolean)) {
        if (toPx(part) !== null) out.push(borderWidthClass(prefix, part));
        else if (KEYWORD_MAPS['border-style'][part.toLowerCase()]) {
          if (part.toLowerCase() !== 'solid') out.push(KEYWORD_MAPS['border-style'][part.toLowerCase()]);
        } else out.push(colorClass('border', part));
      }
      return out;
    }
    case 'box-shadow': return [lv === 'none' ? 'shadow-none' : `shadow-${arb(v)}`];
    case 'opacity': {
      const n = Math.round(parseFloat(v) * 100);
      return [!Number.isNaN(n) && n % 5 === 0 ? `opacity-${n}` : `opacity-${arb(v)}`];
    }
    case 'overflow': case 'overflow-x': case 'overflow-y':
      if (OVERFLOW.includes(lv)) return [`${p}-${lv}`];
      break;
    case 'cursor': return [/^[a-z-]+$/.test(lv) ? `cursor-${lv}` : `cursor-${arb(v)}`];
    case 'z-index': return [['0', '10', '20', '30', '40', '50', 'auto'].includes(lv) ? `z-${lv}` : `z-${arb(v)}`];
    case 'grid-template-columns': case 'grid-template-rows': {
      const prefix = p === 'grid-template-columns' ? 'grid-cols' : 'grid-rows';
      const m = lv.match(/^repeat\(\s*(\d+)\s*,\s*(minmax\(\s*0\s*,\s*1fr\s*\)|1fr)\s*\)$/);
      if (m) return [`${prefix}-${m[1]}`];
      return lv === 'none' ? [`${prefix}-none`] : [`${prefix}-${arb(v)}`];
    }
    case 'aspect-ratio':
      if (lv === '1 / 1' || lv === '1') return ['aspect-square'];
      if (lv === '16 / 9') return ['aspect-video'];
      return [`aspect-${arb(v)}`];
    case 'transition':
      return lv === 'none' ? ['transition-none'] : [`[transition:${v.replace(/\s+/g, '_')}]`];
    default:
      break;
  }
  return [`[${p}:${v.replace(/\s+/g, '_')}]`];
}

/** Pull declarations out of raw CSS: a rule (`.a { ... }`), a declaration list, or inline style. */
function extractDeclarations(css) {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const open = noComments.indexOf('{');
  const body = open >= 0 ? noComments.slice(open + 1, noComments.lastIndexOf('}') > open ? noComments.lastIndexOf('}') : undefined) : noComments;
  return parseStyleDeclarations(body.replace(/\n/g, ' '));
}

/** CSS → space-separated Tailwind classes. */
function cssToTailwind(css) {
  const classes = [];
  for (const [prop, rawValue] of extractDeclarations(css)) {
    const important = /!important\s*$/i.test(rawValue);
    const value = rawValue.replace(/\s*!important\s*$/i, '');
    for (const cls of declarationToClasses(prop, value)) classes.push(important ? `!${cls}` : cls);
  }
  return [...new Set(classes)].join(' ');
}

/** CSS → React inline-style object literal. */
function cssToStyleObject(css) {
  // Bare numbers in CSS are only valid for unitless properties, so they stay numbers in JS.
  const lines = extractDeclarations(css).map(([p, v]) =>
    `  ${cssPropToJs(p)}: ${/^-?\d*\.?\d+$/.test(v) ? v : `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`},`,
  );
  return `{\n${lines.join('\n')}\n}`;
}

module.exports = { cssToTailwind, cssToStyleObject, declarationToClasses, extractDeclarations };
