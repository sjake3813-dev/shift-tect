'use strict';

/** Split "fooBar-baz_qux HTTPServer" → ['foo','Bar','baz','qux','HTTP','Server']. */
function words(input) {
  return String(input)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

const cap = (w) => w[0].toUpperCase() + w.slice(1).toLowerCase();

const camelCase = (s) => words(s).map((w, i) => (i ? cap(w) : w.toLowerCase())).join('');
const pascalCase = (s) => words(s).map(cap).join('');
const snakeCase = (s) => words(s).map((w) => w.toLowerCase()).join('_');
const kebabCase = (s) => words(s).map((w) => w.toLowerCase()).join('-');
const constantCase = (s) => words(s).map((w) => w.toUpperCase()).join('_');
const titleCase = (s) => words(s).map(cap).join(' ');
const slugify = (s) => kebabCase(s);

/** Apply a per-line transform so multi-line lists of identifiers convert line by line. */
const perLine = (fn) => (s) => s.split('\n').map((line) => (line.trim() ? fn(line) : line)).join('\n');

module.exports = {
  words,
  camelCase: perLine(camelCase),
  pascalCase: perLine(pascalCase),
  snakeCase: perLine(snakeCase),
  kebabCase: perLine(kebabCase),
  constantCase: perLine(constantCase),
  titleCase: perLine(titleCase),
  slugify: perLine(slugify),
};
