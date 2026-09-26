'use strict';

// Tailwind CSS v3 default palette, shades 50-950.
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
const PALETTE_SOURCE = {
  slate: 'f8fafc f1f5f9 e2e8f0 cbd5e1 94a3b8 64748b 475569 334155 1e293b 0f172a 020617',
  gray: 'f9fafb f3f4f6 e5e7eb d1d5db 9ca3af 6b7280 4b5563 374151 1f2937 111827 030712',
  zinc: 'fafafa f4f4f5 e4e4e7 d4d4d8 a1a1aa 71717a 52525b 3f3f46 27272a 18181b 09090b',
  neutral: 'fafafa f5f5f5 e5e5e5 d4d4d4 a3a3a3 737373 525252 404040 262626 171717 0a0a0a',
  stone: 'fafaf9 f5f5f4 e7e5e4 d6d3d1 a8a29e 78716c 57534e 44403c 292524 1c1917 0c0a09',
  red: 'fef2f2 fee2e2 fecaca fca5a5 f87171 ef4444 dc2626 b91c1c 991b1b 7f1d1d 450a0a',
  orange: 'fff7ed ffedd5 fed7aa fdba74 fb923c f97316 ea580c c2410c 9a3412 7c2d12 431407',
  amber: 'fffbeb fef3c7 fde68a fcd34d fbbf24 f59e0b d97706 b45309 92400e 78350f 451a03',
  yellow: 'fefce8 fef9c3 fef08a fde047 facc15 eab308 ca8a04 a16207 854d0e 713f12 422006',
  lime: 'f7fee7 ecfccb d9f99d bef264 a3e635 84cc16 65a30d 4d7c0f 3f6212 365314 1a2e05',
  green: 'f0fdf4 dcfce7 bbf7d0 86efac 4ade80 22c55e 16a34a 15803d 166534 14532d 052e16',
  emerald: 'ecfdf5 d1fae5 a7f3d0 6ee7b7 34d399 10b981 059669 047857 065f46 064e3b 022c22',
  teal: 'f0fdfa ccfbf1 99f6e4 5eead4 2dd4bf 14b8a6 0d9488 0f766e 115e59 134e4a 042f2e',
  cyan: 'ecfeff cffafe a5f3fc 67e8f9 22d3ee 06b6d4 0891b2 0e7490 155e75 164e63 083344',
  sky: 'f0f9ff e0f2fe bae6fd 7dd3fc 38bdf8 0ea5e9 0284c7 0369a1 075985 0c4a6e 082f49',
  blue: 'eff6ff dbeafe bfdbfe 93c5fd 60a5fa 3b82f6 2563eb 1d4ed8 1e40af 1e3a8a 172554',
  indigo: 'eef2ff e0e7ff c7d2fe a5b4fc 818cf8 6366f1 4f46e5 4338ca 3730a3 312e81 1e1b4b',
  violet: 'f5f3ff ede9fe ddd6fe c4b5fd a78bfa 8b5cf6 7c3aed 6d28d9 5b21b6 4c1d95 2e1065',
  purple: 'faf5ff f3e8ff e9d5ff d8b4fe c084fc a855f7 9333ea 7e22ce 6b21a8 581c87 3b0764',
  fuchsia: 'fdf4ff fae8ff f5d0fe f0abfc e879f9 d946ef c026d3 a21caf 86198f 701a75 4a044e',
  pink: 'fdf2f8 fce7f3 fbcfe8 f9a8d4 f472b6 ec4899 db2777 be185d 9d174d 831843 500724',
  rose: 'fff1f2 ffe4e6 fecdd3 fda4af fb7185 f43f5e e11d48 be123c 9f1239 881337 4c0519',
};

const TAILWIND_COLORS = [
  { name: 'black', hex: '#000000' },
  { name: 'white', hex: '#ffffff' },
];
for (const [family, list] of Object.entries(PALETTE_SOURCE)) {
  list.split(' ').forEach((hex, i) => TAILWIND_COLORS.push({ name: `${family}-${SHADES[i]}`, hex: `#${hex}` }));
}

const NAMED = {
  black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff',
  transparent: '#00000000',
};

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function parseChannel(value, max) {
  const v = value.trim();
  if (v.endsWith('%')) return (parseFloat(v) / 100) * max;
  return parseFloat(v);
}

function parseAlpha(value) {
  if (value === undefined) return 1;
  const v = value.trim();
  return clamp(v.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v), 0, 1);
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = clamp(s, 0, 1);
  l = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] :
    h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
}

function rgbToHsl({ r, g, b }) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/**
 * Parse a CSS color string (hex, rgb[a](), hsl[a](), or a few keywords).
 * @returns {{r:number,g:number,b:number,a:number}|null}
 */
function parseColor(input) {
  if (typeof input !== 'string') return null;
  const s = input.trim().replace(/;$/, '').trim().toLowerCase();
  if (!s) return null;

  if (NAMED[s]) return parseColor(NAMED[s]);

  const hex = s.match(/^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/);
  if (hex) {
    let h = hex[1];
    if (h.length <= 4) h = h.split('').map((c) => c + c).join('');
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? Math.round((parseInt(h.slice(6, 8), 16) / 255) * 100) / 100 : 1,
    };
  }

  const fn = s.match(/^(rgba?|hsla?)\(\s*([^)]*)\)$/);
  if (!fn) return null;
  const parts = fn[2].split(/\s*[,/]\s*|\s+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4) return null;

  if (fn[1].startsWith('rgb')) {
    const [r, g, b] = parts.slice(0, 3).map((p) => parseChannel(p, 255));
    if ([r, g, b].some((n) => Number.isNaN(n))) return null;
    return { r: Math.round(clamp(r, 0, 255)), g: Math.round(clamp(g, 0, 255)), b: Math.round(clamp(b, 0, 255)), a: parseAlpha(parts[3]) };
  }

  const h = parseFloat(parts[0]);
  const sat = parseFloat(parts[1]) / 100;
  const lig = parseFloat(parts[2]) / 100;
  if ([h, sat, lig].some((n) => Number.isNaN(n))) return null;
  return { ...hslToRgb(h, sat, lig), a: parseAlpha(parts[3]) };
}

const hex2 = (n) => n.toString(16).padStart(2, '0');

function toHex(c) {
  const base = `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  return c.a < 1 ? base + hex2(Math.round(c.a * 255)) : base;
}

function toRgbString(c) {
  return c.a < 1 ? `rgb(${c.r} ${c.g} ${c.b} / ${c.a})` : `rgb(${c.r} ${c.g} ${c.b})`;
}

function toHslString(c) {
  const { h, s, l } = rgbToHsl(c);
  return c.a < 1 ? `hsl(${h} ${s}% ${l}% / ${c.a})` : `hsl(${h} ${s}% ${l}%)`;
}

function srgbToLinear(v) {
  const n = v / 255;
  return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
}

function rgbToLab({ r, g, b }) {
  const R = srgbToLinear(r), G = srgbToLinear(g), B = srgbToLinear(b);
  // D65 reference white
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

function deltaE(c1, c2) {
  const a = rgbToLab(c1), b = rgbToLab(c2);
  return Math.sqrt((a.L - b.L) ** 2 + (a.a - b.a) ** 2 + (a.b - b.b) ** 2);
}

const PALETTE_PARSED = TAILWIND_COLORS.map((t) => ({ ...t, rgb: parseColor(t.hex) }));

/** Nearest Tailwind palette color by CIE76 ΔE. */
function nearestTailwind(color) {
  let best = null;
  for (const t of PALETTE_PARSED) {
    const d = deltaE(color, t.rgb);
    if (!best || d < best.deltaE) best = { name: t.name, hex: t.hex, deltaE: d };
  }
  best.deltaE = Math.round(best.deltaE * 100) / 100;
  return best;
}

function alphaSuffix(c) {
  if (c.a >= 1) return '';
  const pct = Math.round(c.a * 100);
  return pct % 5 === 0 ? `/${pct}` : `/[${c.a}]`;
}

/** `bg-blue-500` (nearest palette match). */
function toTailwindClass(input, { prefix = 'bg' } = {}) {
  const c = typeof input === 'string' ? parseColor(input) : input;
  if (!c) throw new Error('Not a color');
  if (c.a === 0) return `${prefix}-transparent`;
  return `${prefix}-${nearestTailwind(c).name}${alphaSuffix(c)}`;
}

/** `bg-[#3b82f7]` (exact arbitrary value). */
function toTailwindArbitrary(input, { prefix = 'bg' } = {}) {
  const c = typeof input === 'string' ? parseColor(input) : input;
  if (!c) throw new Error('Not a color');
  return `${prefix}-[${toHex(c)}]`;
}

/** Exact palette class when ΔE <= 1 (imperceptible), otherwise an arbitrary value. */
function toTailwindBest(c, prefix) {
  if (c.a === 0) return `${prefix}-transparent`;
  const near = nearestTailwind(c);
  return near.deltaE <= 1 ? `${prefix}-${near.name}${alphaSuffix(c)}` : `${prefix}-[${toHex(c)}]`;
}

module.exports = {
  TAILWIND_COLORS,
  parseColor,
  toHex,
  toRgbString,
  toHslString,
  rgbToHsl,
  deltaE,
  nearestTailwind,
  toTailwindClass,
  toTailwindArbitrary,
  toTailwindBest,
};
