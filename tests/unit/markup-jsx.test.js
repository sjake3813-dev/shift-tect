'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runTransform } = require('../../src/core');

const FIGMA_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: Figma -->
<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
  <path fill-rule="evenodd" clip-rule="evenodd" d="M12 2L2 22h20L12 2z" stroke="#111827" stroke-width="2" stroke-linecap="round"/>
  <use xlink:href="#a" class="icon" style="opacity: 0.5; stroke-dasharray: 4 2"/>
</svg>`;

test('SVG → JSX renames attributes and drops XML prolog/comments', () => {
  const out = runTransform('svg.toJsx', FIGMA_SVG);
  assert.ok(out.startsWith('<svg width="24"'));
  assert.ok(!out.includes('<?xml'));
  assert.ok(!out.includes('Generator'));
  assert.match(out, /fillRule="evenodd"/);
  assert.match(out, /clipRule="evenodd"/);
  assert.match(out, /strokeWidth="2"/);
  assert.match(out, /strokeLinecap="round"/);
  assert.match(out, /xmlnsXlink="http:\/\/www\.w3\.org\/1999\/xlink"/);
  assert.match(out, /xlinkHref="#a"/);
  assert.match(out, /className="icon"/);
  assert.match(out, /style=\{\{ opacity: '0\.5', strokeDasharray: '4 2' \}\}/);
  assert.match(out, /viewBox="0 0 24 24"/);
});

test('SVG → React component forwards props', () => {
  const out = runTransform('svg.toReact', '<svg viewBox="0 0 1 1"><rect/></svg>', { componentName: 'arrow-up' });
  assert.match(out, /import type \{ SVGProps \} from 'react';/);
  assert.match(out, /export default function ArrowUp\(props: SVGProps<SVGSVGElement>\)/);
  assert.match(out, /<svg viewBox="0 0 1 1" \{\.\.\.props\}>/);
});

test('HTML → JSX self-closes void tags, escapes braces, drops inline handlers', () => {
  const out = runTransform('html.toJsx', '<label for="e" class="lbl" onclick="go()">Email {x}</label><input type="email" readonly><br>');
  assert.equal(out, '<label htmlFor="e" className="lbl">Email {\'{\'}x{\'}\'}</label><input type="email" readOnly /><br />');
});

test('style/script content becomes a template literal', () => {
  const out = runTransform('html.toJsx', '<style>.a { color: red; }</style>');
  assert.equal(out, '<style>{`.a { color: red; }`}</style>');
});

test('data- and aria- attributes stay hyphenated', () => {
  const out = runTransform('html.toJsx', '<button data-test-id="x" aria-label="Close" tabindex="0"></button>');
  assert.equal(out, '<button data-test-id="x" aria-label="Close" tabIndex="0"></button>');
});

test('SVG → CSS data URI is URL-encoded, single-quoted', () => {
  const out = runTransform('svg.toDataUri', '<svg xmlns="http://www.w3.org/2000/svg"><circle fill="#f00"/></svg>');
  assert.ok(out.startsWith('url("data:image/svg+xml,'));
  assert.match(out, /%3Csvg xmlns='http:\/\/www\.w3\.org\/2000\/svg'%3E/);
  assert.match(out, /fill='%23f00'/);
});
