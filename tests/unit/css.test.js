'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runTransform } = require('../../src/core');

test('common layout CSS → Tailwind', () => {
  const css = `.card {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 8px 24px;
    border-radius: 8px;
    background-color: #ffffff;
    color: #111827;
    font-size: 14px;
    font-weight: 600;
  }`;
  assert.equal(
    runTransform('css.toTailwind', css),
    'flex flex-col items-center justify-between gap-4 py-2 px-6 rounded-lg bg-white text-gray-900 text-sm font-semibold',
  );
});

test('off-scale values become arbitrary values', () => {
  assert.equal(runTransform('css.toTailwind', 'margin-top: 13px; color: #123456;'), 'mt-[13px] text-[#123456]');
});

test('rem, negative margins, fractions, borders, !important', () => {
  assert.equal(
    runTransform('css.toTailwind', 'padding: 1rem; margin-left: -8px; width: 50%; border: 1px solid #e5e7eb; z-index: 10 !important;'),
    'p-4 -ml-2 w-1/2 border border-gray-200 !z-10',
  );
});

test('unknown properties fall back to arbitrary properties', () => {
  assert.equal(runTransform('css.toTailwind', 'mix-blend-mode: multiply;'), '[mix-blend-mode:multiply]');
});

test('grid repeat → grid-cols-N', () => {
  assert.equal(runTransform('css.toTailwind', 'display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));'), 'grid grid-cols-3');
});

test('CSS → React style object', () => {
  assert.equal(
    runTransform('css.toStyleObject', 'background-color: #fff; -webkit-line-clamp: 2; line-height: 1.5; --brand: red;'),
    "{\n  backgroundColor: '#fff',\n  WebkitLineClamp: 2,\n  lineHeight: 1.5,\n  '--brand': 'red',\n}",
  );
});
