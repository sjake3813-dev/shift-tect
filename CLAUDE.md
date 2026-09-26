# Shift — Project Instructions

Shift is a macOS menu-bar clipboard and asset vault for frontend developers, UI designers and technical writers.
It detects what you copied (JSON, SVG, colors, CSS, CSV, JWT, URLs, images and more), transforms it in place
with hotkeys, and keeps reusable snippets in per-project vaults shown as a radial menu.

## Safety Directives

> **NEVER** delete files (`rm`, `rm -rf`) without explicit user permission.
> **NEVER** modify the protected installation (`~/.coditect`). It is read-only.
> **NEVER** push to GitHub or create a remote repo without explicit approval. This project is local-git only for now.

## Stack

| Layer | Choice |
|-------|--------|
| Shell | Electron (menu-bar / accessory app, macOS first) |
| Language | Plain modern JavaScript (CommonJS in main, ES in renderer), no build step |
| Transform engine | `src/core/` — pure functions, no Electron imports, unit tested with `node:test` |
| Persistence | Single JSON file in Electron `userData` + PNG files for image clips |

## Layout

| Path | Purpose |
|------|---------|
| `src/core/` | Detection + transforms (pure, testable). **All new transforms go here.** |
| `src/main/` | Electron main process: tray, clipboard watcher, hotkeys, windows, IPC, store |
| `src/renderer/` | UI: `app/` (history/vaults/rules/settings), `palette/`, `radial/`, `hud/` |
| `tests/unit/` | `node --test` suites for `src/core` |
| `docs/` | Plan, ADRs, guides |

## Rules

- Keep `src/core` free of Electron and Node-only APIs except `Buffer` (it must stay unit-testable).
- Every transform needs a test in `tests/unit/`.
- Renderer windows run with `contextIsolation: true`, `sandbox: true`, no `nodeIntegration`; talk to main only via `preload.js`.
- Never log or persist clipboard content from excluded apps (password managers) or concealed pasteboard types.

## Commands

```bash
npm install
npm start        # run the app
npm test         # unit tests for the transform engine
npm run demo     # run with seeded demo data in a throwaway profile
```

**Owner:** Jake Smith · **Doc tier:** T2 (Pilot) · **Created:** 2026-09-26 · **Project UUID:** `63bc6357-e14d-45d2-aea8-025b6150e39b`
**Electron:** pinned to 43.7.5, see `docs/adrs/ADR-001-pin-electron-43-sync-clipboard.md` before upgrading.
