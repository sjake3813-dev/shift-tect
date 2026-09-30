'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FakeClipboard, fakeImage } = require('./fake-clipboard');
const { ClipboardWatcher } = require('../../src/main/clipboard-watcher');
const { InlineEngine, DEFAULT_PASTE_DELAY_MS, CAPTURE_POLL_MS, CAPTURE_MAX_MS } = require('../../src/main/inline');
const { Store } = require('../../src/main/store');

// ---------- ClipboardWatcher ----------

function watcherWith(cb) {
  const w = new ClipboardWatcher(cb);
  const events = [];
  w.on('change', (c) => events.push(c));
  w.on('skipped', (why) => events.push({ skipped: why }));
  w.sync();
  return { w, events };
}

test('watcher emits text and image changes once', () => {
  const cb = new FakeClipboard();
  const { w, events } = watcherWith(cb);
  cb.writeText('hello');
  w.tick();
  w.tick();
  cb.set({ image: fakeImage('a') });
  w.tick();
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], { kind: 'text', text: 'hello' });
  assert.equal(events[1].kind, 'image');
});

test('watcher ignores its own writes after sync() and while paused', () => {
  const cb = new FakeClipboard();
  const { w, events } = watcherWith(cb);
  cb.writeText('from shift');
  w.sync();
  w.tick();
  w.pause();
  cb.writeText('during inline op');
  w.tick();
  w.resume();
  w.tick();
  assert.equal(events.length, 0);
});

test('watcher skips concealed (password manager) copies', () => {
  const cb = new FakeClipboard();
  const { w, events } = watcherWith(cb);
  cb.set({ text: 'hunter2', formats: ['org.nspasteboard.ConcealedType'] });
  w.tick();
  assert.deepEqual(events, [{ skipped: 'private' }]);
});

// ---------- InlineEngine ----------

function engine(cb, { selection = null, accessibility = true, restore = true, settings = {}, copyLagPolls = 0 } = {}) {
  const keys = [];
  const delays = [];
  let pendingCopy = null;
  const watcher = { depth: 0, pause() { this.depth++; }, resume() { this.depth--; } };
  const inline = new InlineEngine({
    clipboard: cb,
    watcher,
    getSettings: () => ({ restoreClipboard: restore, ...settings }),
    sleep: async (ms) => {
      delays.push(ms);
      // A slow target app finishes its ⌘C only after `copyLagPolls` polls.
      if (pendingCopy && delays.length >= pendingCopy.at) { cb.writeText(pendingCopy.text); pendingCopy = null; }
    },
    commandKey: async (k) => {
      if (!accessibility) throw new Error('not allowed to send keystrokes');
      keys.push(k);
      if (k === 'c' && selection !== null) { // the target app copies its selection
        if (copyLagPolls) pendingCopy = { text: selection, at: delays.length + copyLagPolls };
        else cb.writeText(selection);
      }
    },
  });
  return { inline, keys, watcher, delays };
}

test('captures the selection, pastes output, restores the original clipboard', async () => {
  const cb = new FakeClipboard();
  cb.writeText('user clipboard');
  const { inline, keys, watcher } = engine(cb, { selection: '#3b82f6' });

  const session = await inline.beginCapture();
  assert.equal(session.source, 'selection');
  assert.deepEqual(session.clip, { kind: 'text', text: '#3b82f6' });

  const { pasted } = await inline.commit(session, 'bg-blue-500');
  assert.equal(pasted, true);
  assert.deepEqual(keys, ['c', 'v']);
  assert.ok(cb.writes.includes('bg-blue-500'), 'output was on the clipboard for ⌘V');
  assert.equal(cb.readText(), 'user clipboard');
  assert.equal(watcher.depth, 0);
});

test('with no selection, falls back to the existing clipboard content', async () => {
  const cb = new FakeClipboard();
  cb.writeText('{"a":1}');
  const { inline } = engine(cb, { selection: null });
  const session = await inline.beginCapture();
  assert.equal(session.source, 'clipboard');
  assert.equal(session.clip.text, '{"a":1}');
  assert.equal(cb.readText(), '{"a":1}', 'capture marker was cleaned up');
});

test('without Accessibility, output is left on the clipboard for a manual paste', async () => {
  const cb = new FakeClipboard();
  cb.writeText('#ef4444');
  const { inline, watcher } = engine(cb, { accessibility: false });
  const session = await inline.beginCapture();
  assert.equal(session.accessibility, false);
  assert.equal(session.clip.text, '#ef4444');
  const { pasted } = await inline.commit(session, 'bg-red-500');
  assert.equal(pasted, false);
  assert.equal(cb.readText(), 'bg-red-500');
  assert.equal(watcher.depth, 0);
});

test('cancel restores the clipboard after a selection capture', async () => {
  const cb = new FakeClipboard();
  cb.set({ text: 'keep me', html: '<b>keep me</b>' });
  const { inline } = engine(cb, { selection: 'selected' });
  const session = await inline.beginCapture();
  inline.cancel(session);
  assert.equal(cb.readText(), 'keep me');
  assert.equal(cb.readHTML(), '<b>keep me</b>');
});

test('waits the configured paste delay (default 350 ms) before restoring the clipboard', async () => {
  const cb = new FakeClipboard();
  cb.writeText('user clipboard');

  const def = engine(cb, { selection: 'x' });
  await def.inline.commit(await def.inline.beginCapture(), 'out');
  assert.equal(def.delays.at(-1), DEFAULT_PASTE_DELAY_MS);
  assert.equal(DEFAULT_PASTE_DELAY_MS, 350);

  const slow = engine(cb, { selection: 'x', settings: { pasteDelayMs: 750 } });
  await slow.inline.commit(await slow.inline.beginCapture(), 'out');
  assert.equal(slow.delays.at(-1), 750);
});

test('a slow app that answers ⌘C late is still captured', async () => {
  const cb = new FakeClipboard();
  cb.writeText('user clipboard');
  const { inline, delays } = engine(cb, { selection: 'late selection', copyLagPolls: 12 }); // ~240 ms
  const session = await inline.beginCapture();
  assert.equal(session.source, 'selection');
  assert.equal(session.clip.text, 'late selection');
  assert.equal(delays.length, 12, 'stops polling as soon as the selection shows up');
});

test('with nothing selected, capture gives up after 500 ms of 20 ms polls', async () => {
  const cb = new FakeClipboard();
  cb.writeText('user clipboard');
  const { inline, delays } = engine(cb, { selection: null });
  await inline.beginCapture();
  assert.equal(delays.length, CAPTURE_MAX_MS / CAPTURE_POLL_MS);
  assert.ok(delays.every((d) => d === CAPTURE_POLL_MS));
  assert.equal(delays.reduce((a, b) => a + b, 0), 500);
});

// ---------- Store ----------

function tmpStore() {
  return new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'shift-test-')));
}

test('store dedupes re-copied text, keeps pins, respects the limit', () => {
  const s = tmpStore();
  s.updateSettings({ historyLimit: 2 });
  const first = s.addHistory({ kind: 'text', text: 'a', type: 'text' });
  s.updateHistory(first.id, { pinned: true });
  s.addHistory({ kind: 'text', text: 'b', type: 'text' });
  s.addHistory({ kind: 'text', text: 'c', type: 'text' });
  s.addHistory({ kind: 'text', text: 'd', type: 'text' });
  assert.deepEqual(s.data.history.map((h) => h.text), ['d', 'c', 'a']);
  s.addHistory({ kind: 'text', text: 'a', type: 'text' });
  assert.equal(s.data.history[0].text, 'a');
  assert.equal(s.data.history[0].pinned, true);
  assert.equal(s.data.history.filter((h) => h.text === 'a').length, 1);
});

test('context rules match by type and app (case-insensitive, * wildcard)', () => {
  const s = tmpStore();
  s.data.rules = [];
  s.addRule({ type: 'svg', app: 'Figma', transformId: 'svg.toJsx' });
  s.addRule({ type: 'color', app: '*', transformId: 'color.toTailwind' });
  s.addRule({ type: 'json', app: '*', transformId: 'json.toZod', enabled: false });
  assert.equal(s.matchRule('svg', 'figma').transformId, 'svg.toJsx');
  assert.equal(s.matchRule('svg', 'Sketch'), undefined);
  assert.equal(s.matchRule('color', 'Anything').transformId, 'color.toTailwind');
  assert.equal(s.matchRule('json', 'Postman'), undefined);
});

test('vault cycling wraps around and data persists to disk', () => {
  const s = tmpStore();
  const v2 = s.createVault('Second');
  s.addSnippet(v2.id, { content: 'const x = 1;' });
  assert.equal(s.cycleVault(1).id, v2.id);
  assert.equal(s.cycleVault(1).name, 'Starter');
  s.flush();
  const reloaded = new Store(s.dir);
  assert.equal(reloaded.data.vaults[1].snippets[0].name, 'const x = 1;');
});
