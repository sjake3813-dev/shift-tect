'use strict';

const color = require('./color');
const jsonTypes = require('./json-types');
const markup = require('./markup-jsx');
const css = require('./css');
const text = require('./text');
const data = require('./data');
const { detect, TYPE_LABELS } = require('./detect');

const TEXT_TYPES = ['json', 'svg', 'html', 'color', 'css', 'csv', 'jwt', 'url', 'base64', 'identifier', 'text'];

const pretty = (s) => JSON.stringify(JSON.parse(s), null, 2);
const minify = (s) => JSON.stringify(JSON.parse(s));
const colorOf = (s) => {
  const c = color.parseColor(s);
  if (!c) throw new Error('Not a color');
  return c;
};

/**
 * Transform catalog. `run(input, settings)` returns a string.
 * Image transforms receive `{ dataUrl, width, height }`, everything else a string.
 * The first transform listed for a type with `primary: true` is used by the smart hotkey.
 */
const TRANSFORMS = [
  // JSON
  { id: 'json.toTypeScript', label: 'TypeScript interfaces', types: ['json'], primary: true, lang: 'ts', run: (s) => jsonTypes.jsonToTypeScript(s) },
  { id: 'json.toZod', label: 'Zod schema', types: ['json'], lang: 'ts', run: (s) => jsonTypes.jsonToZod(s) },
  { id: 'json.pretty', label: 'Pretty-print', types: ['json'], lang: 'json', run: pretty },
  { id: 'json.minify', label: 'Minify', types: ['json'], lang: 'json', run: minify },
  { id: 'json.toCsv', label: 'CSV', types: ['json'], lang: 'csv', run: (s) => data.jsonToCsv(s) },
  { id: 'json.toMarkdown', label: 'Markdown table', types: ['json'], lang: 'md', run: (s) => data.jsonToMarkdown(s) },

  // SVG / HTML
  { id: 'svg.toJsx', label: 'JSX markup', types: ['svg'], primary: true, lang: 'jsx', run: (s) => markup.markupToJsx(s) },
  { id: 'svg.toReact', label: 'React component (TSX)', types: ['svg'], lang: 'tsx', run: (s, o) => markup.svgToReactComponent(s, { name: o.componentName || 'Icon' }) },
  { id: 'svg.toDataUri', label: 'CSS background (data URI)', types: ['svg'], lang: 'css', run: (s) => markup.svgToDataUri(s) },
  { id: 'svg.minify', label: 'Minify SVG', types: ['svg'], lang: 'svg', run: (s) => markup.minifyMarkup(s) },
  { id: 'html.toJsx', label: 'JSX', types: ['html'], primary: true, lang: 'jsx', run: (s) => markup.markupToJsx(s) },

  // Color
  { id: 'color.toTailwind', label: 'Tailwind class (nearest)', types: ['color'], primary: true, lang: 'text', run: (s, o) => color.toTailwindClass(colorOf(s), { prefix: o.tailwindPrefix || 'bg' }) },
  { id: 'color.toTailwindArbitrary', label: 'Tailwind arbitrary value', types: ['color'], lang: 'text', run: (s, o) => color.toTailwindArbitrary(colorOf(s), { prefix: o.tailwindPrefix || 'bg' }) },
  { id: 'color.toHex', label: 'HEX', types: ['color'], lang: 'text', run: (s) => color.toHex(colorOf(s)) },
  { id: 'color.toRgb', label: 'RGB', types: ['color'], lang: 'css', run: (s) => color.toRgbString(colorOf(s)) },
  { id: 'color.toHsl', label: 'HSL', types: ['color'], lang: 'css', run: (s) => color.toHslString(colorOf(s)) },
  { id: 'color.toCssVar', label: 'CSS custom property', types: ['color'], lang: 'css', run: (s) => `--color-${color.nearestTailwind(colorOf(s)).name}: ${color.toHex(colorOf(s))};` },

  // CSS
  { id: 'css.toTailwind', label: 'Tailwind classes', types: ['css'], primary: true, lang: 'text', run: (s) => css.cssToTailwind(s) },
  { id: 'css.toStyleObject', label: 'React style object', types: ['css'], lang: 'js', run: (s) => css.cssToStyleObject(s) },

  // CSV
  { id: 'csv.toJson', label: 'JSON array', types: ['csv'], primary: true, lang: 'json', run: (s) => data.csvToJson(s) },
  { id: 'csv.toMarkdown', label: 'Markdown table', types: ['csv'], lang: 'md', run: (s) => data.csvToMarkdown(s) },

  // Tokens / encodings
  { id: 'jwt.decode', label: 'Decode JWT', types: ['jwt'], primary: true, lang: 'js', run: (s) => data.jwtDecode(s) },
  { id: 'url.decode', label: 'URL-decode', types: ['url', 'text'], primary: true, lang: 'text', run: (s) => data.urlDecode(s) },
  { id: 'url.toJson', label: 'Query params → JSON', types: ['url'], lang: 'json', run: (s) => data.urlToJson(s) },
  { id: 'base64.decode', label: 'Decode Base64', types: ['base64'], primary: true, lang: 'text', run: (s) => data.base64Decode(s) },

  // Identifiers / text
  { id: 'case.camel', label: 'camelCase', types: ['identifier', 'text'], primary: true, lang: 'text', run: text.camelCase },
  { id: 'case.pascal', label: 'PascalCase', types: ['identifier', 'text'], lang: 'text', run: text.pascalCase },
  { id: 'case.snake', label: 'snake_case', types: ['identifier', 'text'], lang: 'text', run: text.snakeCase },
  { id: 'case.kebab', label: 'kebab-case', types: ['identifier', 'text'], lang: 'text', run: text.kebabCase },
  { id: 'case.constant', label: 'CONSTANT_CASE', types: ['identifier', 'text'], lang: 'text', run: text.constantCase },
  { id: 'case.title', label: 'Title Case', types: ['identifier', 'text'], lang: 'text', run: text.titleCase },
  { id: 'text.slugify', label: 'Slugify', types: ['text'], lang: 'text', run: text.slugify },

  // Universal text transforms
  { id: 'text.jsonString', label: 'JSON string literal', types: TEXT_TYPES, universal: true, lang: 'json', run: (s) => JSON.stringify(s) },
  { id: 'text.toBase64', label: 'Encode Base64', types: TEXT_TYPES.filter((t) => t !== 'base64'), universal: true, lang: 'text', run: (s) => data.base64Encode(s) },

  // Images
  { id: 'image.toDataUri', label: 'Data URI', types: ['image'], primary: true, lang: 'text', run: (img) => data.imageToDataUri(img) },
  { id: 'image.toImgTag', label: '<img> tag', types: ['image'], lang: 'html', run: (img) => data.imageToImgTag(img) },
  { id: 'image.toCssBackground', label: 'CSS background', types: ['image'], lang: 'css', run: (img) => data.imageToCssBackground(img) },
];

const BY_ID = new Map(TRANSFORMS.map((t) => [t.id, t]));

/** Transforms for a type, type-specific ones first and universal ones last. */
function transformsFor(type) {
  const matching = TRANSFORMS.filter((t) => t.types.includes(type));
  return [...matching.filter((t) => !t.universal), ...matching.filter((t) => t.universal)];
}

function primaryTransformFor(type) {
  if (type === 'text') return null; // prose has no obvious "right" conversion
  return TRANSFORMS.find((t) => t.primary && t.types.includes(type)) || null;
}

function runTransform(id, input, settings = {}) {
  const t = BY_ID.get(id);
  if (!t) throw new Error(`Unknown transform: ${id}`);
  return t.run(input, settings);
}

/** Serializable catalog for the renderer. */
function catalog() {
  return TRANSFORMS.map(({ id, label, types, primary, universal, lang }) => ({ id, label, types, primary: !!primary, universal: !!universal, lang }));
}

module.exports = {
  detect,
  TYPE_LABELS,
  TRANSFORMS,
  transformsFor,
  primaryTransformFor,
  runTransform,
  catalog,
  color,
};
