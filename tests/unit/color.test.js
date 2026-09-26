'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runTransform, color } = require('../../src/core');

test('exact palette hex maps to its Tailwind class', () => {
  assert.equal(runTransform('color.toTailwind', '#3b82f6'), 'bg-blue-500');
  assert.equal(runTransform('color.toTailwind', '#0F172A'), 'bg-slate-900');
});

test('near-miss hex maps to nearest palette class', () => {
  assert.equal(runTransform('color.toTailwind', '#3b83f7'), 'bg-blue-500');
});

test('prefix setting is respected', () => {
  assert.equal(runTransform('color.toTailwind', '#ef4444', { tailwindPrefix: 'text' }), 'text-red-500');
});

test('alpha becomes an opacity modifier', () => {
  assert.equal(runTransform('color.toTailwind', 'rgb(59 130 246 / 0.5)'), 'bg-blue-500/50');
});

test('arbitrary value keeps the exact color', () => {
  assert.equal(runTransform('color.toTailwindArbitrary', '#3B83F7'), 'bg-[#3b83f7]');
});

test('format conversions', () => {
  assert.equal(runTransform('color.toRgb', '#3b82f6'), 'rgb(59 130 246)');
  assert.equal(runTransform('color.toHex', 'rgb(255, 0, 0)'), '#ff0000');
  assert.equal(runTransform('color.toHex', '#abc'), '#aabbcc');
  assert.equal(runTransform('color.toHsl', '#ff0000'), 'hsl(0 100% 50%)');
  assert.equal(runTransform('color.toHex', 'hsl(0 100% 50%)'), '#ff0000');
});

test('nearestTailwind reports a ΔE', () => {
  const n = color.nearestTailwind(color.parseColor('#3b82f6'));
  assert.equal(n.name, 'blue-500');
  assert.equal(n.deltaE, 0);
});

test('palette has black, white and 22 families x 11 shades', () => {
  assert.equal(color.TAILWIND_COLORS.length, 2 + 22 * 11);
});
