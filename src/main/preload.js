'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const on = (channel) => (cb) => {
  const listener = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('shift', {
  // app window
  getState: invoke('state:get'),
  onState: on('state'),
  onView: on('demo:view'),
  transformItem: invoke('history:transform'),
  copyItem: invoke('history:copyItem'),
  deleteItem: invoke('history:delete'),
  clearHistory: invoke('history:clear'),
  pinItem: invoke('history:pin'),
  copyText: invoke('clipboard:copy'),
  createVault: invoke('vault:create'),
  renameVault: invoke('vault:rename'),
  deleteVault: invoke('vault:delete'),
  activateVault: invoke('vault:activate'),
  addSnippet: invoke('snippet:add'),
  updateSnippet: invoke('snippet:update'),
  deleteSnippet: invoke('snippet:delete'),
  moveSnippet: invoke('snippet:move'),
  addRule: invoke('rule:add'),
  updateRule: invoke('rule:update'),
  deleteRule: invoke('rule:delete'),
  updateSettings: invoke('settings:update'),
  requestAccessibility: invoke('system:requestAccessibility'),
  onNav: on('nav'),
  activateLicense: invoke('license:activate'),
  deactivateLicense: invoke('license:deactivate'),
  buyLicense: invoke('license:buy'),

  // palette panel
  onPaletteOpen: on('palette:open'),
  palettePreview: invoke('palette:preview'),
  paletteChoose: invoke('palette:choose'),
  paletteSaveToVault: invoke('palette:saveToVault'),
  paletteCancel: invoke('palette:cancel'),

  // radial panel
  onRadialOpen: on('radial:open'),
  radialChoose: invoke('radial:choose'),
  radialCycle: invoke('radial:cycle'),
  radialCancel: invoke('radial:cancel'),

  // HUD
  onHud: on('hud'),
});
