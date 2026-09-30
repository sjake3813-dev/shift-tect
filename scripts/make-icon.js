'use strict';

/**
 * Renders build/icon.png (1024×1024) from HTML so no design tool is needed.
 * Run with: npm run icon   (electron-builder converts the PNG to .icns)
 */

const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const SIZE = 1024;
const html = `<!doctype html><meta charset="utf-8"><style>
  html,body{margin:0;background:transparent}
  .tile{position:absolute;inset:64px;border-radius:200px;
    background:linear-gradient(145deg,#7c7cff 0%,#5b5bf0 55%,#4338ca 100%);
    box-shadow:0 24px 48px rgba(30,20,120,.35), inset 0 2px 0 rgba(255,255,255,.25);
    display:grid;place-items:center}
  svg{width:520px;height:520px;filter:drop-shadow(0 8px 12px rgba(0,0,0,.25))}
</style>
<div class="tile"><svg viewBox="0 0 18 18"><path d="M9 1.8 16.4 9.2h-4v6.8H5.6V9.2h-4z" fill="none" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg></div>`;

app.dock && app.dock.hide();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: SIZE, height: SIZE, show: false, frame: false, transparent: true, webPreferences: { offscreen: false } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    // Wait for fonts and two animation frames so the page is actually painted before capturing.
    await win.webContents.executeJavaScript(
      'document.fonts.ready.then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))',
    );
    const img = (await win.webContents.capturePage()).resize({ width: SIZE, height: SIZE, quality: 'best' });
    const out = path.join(__dirname, '..', 'build', 'icon.png');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, img.toPNG());
    console.log(`Wrote ${out}`);
  } catch (err) {
    console.error(`Failed to generate icon: ${err.message}`);
    process.exitCode = 1;
  } finally {
    app.quit();
  }
});
