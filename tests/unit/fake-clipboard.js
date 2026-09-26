'use strict';

// Minimal stand-in for Electron's clipboard + nativeImage, enough for the
// watcher and in-line engine (no Electron needed to run the tests).

function fakeImage(id, width = 10, height = 10) {
  return {
    id,
    isEmpty: () => id === null,
    getSize: () => ({ width, height }),
    resize: () => fakeImage(id, 16, 16),
    toBitmap: () => Buffer.from(String(id)),
    toDataURL: () => `data:image/png;base64,${Buffer.from(String(id)).toString('base64')}`,
  };
}

class FakeClipboard {
  constructor() {
    this.text = '';
    this.html = '';
    this.rtf = '';
    this.image = fakeImage(null);
    this.formats = [];
    this.writes = [];
  }
  readText() { return this.text; }
  readHTML() { return this.html; }
  readRTF() { return this.rtf; }
  readImage() { return this.image; }
  availableFormats() {
    const f = [...this.formats];
    if (this.text) f.push('text/plain');
    if (!this.image.isEmpty()) f.push('image/png');
    return f;
  }
  has(format) { return this.formats.includes(format); }
  writeText(t) {
    this.set({ text: t });
  }
  write(data) {
    this.set(data);
  }
  clear() { this.set({}); }
  set({ text = '', html = '', rtf = '', image = fakeImage(null), formats = [] }) {
    Object.assign(this, { text, html, rtf, image, formats });
    this.writes.push(text || (image.isEmpty() ? '(empty)' : `(image ${image.id})`));
  }
}

module.exports = { FakeClipboard, fakeImage };
