'use strict';

const path = require('path');
const { BrowserWindow, screen, nativeImage } = require('electron');

const PRELOAD = path.join(__dirname, 'preload.js');
const RENDERER = path.join(__dirname, '..', 'renderer');

const webPreferences = {
  preload: PRELOAD,
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  spellcheck: false,
};

function createAppWindow() {
  const win = new BrowserWindow({
    width: 1120,
    height: 720,
    minWidth: 820,
    minHeight: 520,
    show: false,
    title: 'Shift Tect',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 16, y: 18 },
    vibrancy: 'sidebar',
    visualEffectState: 'active',
    backgroundColor: '#00000000',
    webPreferences,
  });
  win.loadFile(path.join(RENDERER, 'app', 'index.html'));
  return win;
}

/** Floating, non-activating panel (palette, radial, HUD). */
function createPanel(name, { width, height, focusable = true }) {
  const win = new BrowserWindow({
    width,
    height,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    focusable,
    type: 'panel',
    webPreferences,
  });
  win.setAlwaysOnTop(true, 'pop-up-menu');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(RENDERER, name, 'index.html'));
  return win;
}

/** Place a window at the cursor, centered or anchored below-right, clamped to the display. */
function positionAtCursor(win, { center = false, offsetY = 0 } = {}) {
  const cursor = screen.getCursorScreenPoint();
  const { workArea } = screen.getDisplayNearestPoint(cursor);
  const [w, h] = win.getSize();
  let x = center ? cursor.x - w / 2 : cursor.x - 24;
  let y = center ? cursor.y - h / 2 : cursor.y + 12 + offsetY;
  x = Math.min(Math.max(x, workArea.x + 8), workArea.x + workArea.width - w - 8);
  y = Math.min(Math.max(y, workArea.y + 8), workArea.y + workArea.height - h - 8);
  win.setPosition(Math.round(x), Math.round(y), false);
}

function positionBottomCenter(win) {
  const cursor = screen.getCursorScreenPoint();
  const { workArea } = screen.getDisplayNearestPoint(cursor);
  const [w, h] = win.getSize();
  win.setPosition(Math.round(workArea.x + (workArea.width - w) / 2), Math.round(workArea.y + workArea.height - h - 72), false);
}

/**
 * Menu-bar template icon: an outlined ⇧ (shift key) drawn into a BGRA bitmap,
 * so no binary assets are needed. Rendered at 1x and 2x with 4x4 supersampling.
 */
function createTrayIcon() {
  const poly = [[9, 1.8], [16.4, 9.2], [12.4, 9.2], [12.4, 16], [5.6, 16], [5.6, 9.2], [1.6, 9.2]];
  const stroke = 1.5;

  const distToSegment = (px, py, [ax, ay], [bx, by]) => {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };
  const onStroke = (x, y) => poly.some((p, i) => distToSegment(x, y, p, poly[(i + 1) % poly.length]) <= stroke / 2);

  const render = (scale) => {
    const size = 18 * scale;
    const buf = Buffer.alloc(size * size * 4);
    const ss = 4;
    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        let hits = 0;
        for (let sy = 0; sy < ss; sy++) {
          for (let sx = 0; sx < ss; sx++) {
            if (onStroke((px + (sx + 0.5) / ss) / scale, (py + (sy + 0.5) / ss) / scale)) hits++;
          }
        }
        buf[(py * size + px) * 4 + 3] = Math.round((hits / (ss * ss)) * 255); // black, alpha only
      }
    }
    return buf;
  };

  const img = nativeImage.createEmpty();
  img.addRepresentation({ scaleFactor: 1, width: 18, height: 18, buffer: render(1) });
  img.addRepresentation({ scaleFactor: 2, width: 36, height: 36, buffer: render(2) });
  img.setTemplateImage(true);
  return img;
}

module.exports = { createAppWindow, createPanel, positionAtCursor, positionBottomCenter, createTrayIcon };
