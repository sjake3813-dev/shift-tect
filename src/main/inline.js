'use strict';

const system = require('./system');

// How long to wait for a slow app to read the pasteboard after ⌘V before the user's clipboard is restored.
// Too short and a laggy target (Slack, Xcode…) pastes the old clipboard; configurable as settings.pasteDelayMs.
const DEFAULT_PASTE_DELAY_MS = 350;
// After ⌘C, poll often so a quick app returns fast, but give up after CAPTURE_MAX_MS (nothing selected).
const CAPTURE_POLL_MS = 20;
const CAPTURE_MAX_MS = 500;

/**
 * In-line transformation: grab the current selection from the frontmost app
 * (⌘C), let the caller transform it, paste the result (⌘V), then put the
 * user's original clipboard back.
 *
 * Every session pauses the clipboard watcher, and it resumes on commit/cancel
 * so Shift's own writes never show up as new history entries.
 */
class InlineEngine {
  constructor({ clipboard, watcher, getSettings, commandKey = system.commandKey, sleep = system.sleep }) {
    this.clipboard = clipboard;
    this.watcher = watcher;
    this.getSettings = getSettings;
    this.commandKey = commandKey;
    this.sleep = sleep;
  }

  snapshot() {
    const c = this.clipboard;
    const image = c.readImage();
    return {
      text: c.readText(),
      html: c.readHTML(),
      rtf: c.readRTF(),
      image: image.isEmpty() ? null : image,
    };
  }

  restore(snap) {
    if (!snap) return;
    const data = {};
    if (snap.text) data.text = snap.text;
    if (snap.html) data.html = snap.html;
    if (snap.rtf) data.rtf = snap.rtf;
    if (snap.image) data.image = snap.image;
    if (Object.keys(data).length) this.clipboard.write(data);
    else this.clipboard.clear();
  }

  /**
   * @returns {Promise<{clip: object|null, source: 'selection'|'clipboard', snapshot: object, accessibility: boolean}>}
   */
  async beginCapture() {
    this.watcher.pause();
    const snapshot = this.snapshot();
    const marker = `⁣shift-capture-${Date.now()}`;
    this.clipboard.writeText(marker);

    let accessibility = true;
    let clip = null;
    try {
      await this.commandKey('c');
      for (let i = 0; i < CAPTURE_MAX_MS / CAPTURE_POLL_MS && !clip; i++) {
        await this.sleep(CAPTURE_POLL_MS);
        const text = this.clipboard.readText();
        if (text && text !== marker) clip = { kind: 'text', text };
        else if (!text) {
          const image = this.clipboard.readImage();
          if (!image.isEmpty()) clip = { kind: 'image', image };
        }
      }
    } catch {
      accessibility = false;
    }

    if (clip) return { clip, source: 'selection', snapshot, accessibility };

    // Nothing selected (or no permission): fall back to what was already on the clipboard.
    this.restore(snapshot);
    const fallback = snapshot.text
      ? { kind: 'text', text: snapshot.text }
      : snapshot.image
        ? { kind: 'image', image: snapshot.image }
        : null;
    return { clip: fallback, source: 'clipboard', snapshot, accessibility };
  }

  /** Paste `output` into the frontmost app and restore the clipboard. */
  async commit(session, output) {
    this.clipboard.writeText(output);
    let pasted = true;
    try {
      await this.commandKey('v');
      await this.sleep(this.getSettings().pasteDelayMs || DEFAULT_PASTE_DELAY_MS); // let the target app read the pasteboard
      if (this.getSettings().restoreClipboard) this.restore(session.snapshot);
    } catch {
      pasted = false; // leave the output on the clipboard so the user can paste manually
    }
    this.watcher.resume();
    return { pasted };
  }

  cancel(session) {
    if (session.source === 'selection') this.restore(session.snapshot);
    this.watcher.resume();
  }

  /** Paste arbitrary text (vault snippets) without a capture step. */
  async pasteText(text) {
    this.watcher.pause();
    const snapshot = this.snapshot();
    return this.commit({ snapshot, source: 'direct' }, text);
  }
}

/** Image → the `{ dataUrl, width, height }` shape image transforms take. */
function imageInput(image) {
  const { width, height } = image.getSize();
  return { dataUrl: image.toDataURL(), width, height };
}

module.exports = { InlineEngine, imageInput, DEFAULT_PASTE_DELAY_MS, CAPTURE_POLL_MS, CAPTURE_MAX_MS };
