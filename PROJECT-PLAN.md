# Shift — Project Plan

**Doc tier:** T2 (Pilot) · **Created:** 2026-09-26 · **Status:** Phase 1 (MVP) in progress

## 1. Problem

Frontend developers, UI designers and technical writers copy and paste all day, and much of what they paste
needs manual conversion first: an API response into TypeScript types, an SVG exported from Figma into JSX,
a hex value into a Tailwind class, a CSV into a JSON fixture. Each conversion means switching windows to a
converter website or writing the code by hand.

## 2. Product

Shift is a macOS menu-bar app with three pillars.

| Pillar | What it does |
|--------|--------------|
| **Auto-Type Detection** | Watches the clipboard, classifies each copy (JSON, SVG, HTML, color, CSS, CSV/TSV, JWT, URL, Base64, identifier, text, image) and records its source app. Context rules can auto-transform a copy, e.g. "SVG copied from Figma → JSX". |
| **In-Line Transformation** | Global hotkeys act on the current selection in any app: copy the selection, transform it, paste it back and restore the original clipboard. There's a *smart* hotkey (best transform for the detected type) and a *palette* hotkey (choose a transform, with a live preview). |
| **Project Vaults** | Named collections of snippets. A radial menu at the cursor shows the active vault's 8 slots. Pick one with a number key or click, and it pastes into the target app. Tab cycles vaults. |

## 3. Architecture

```
┌───────────────────────── Electron main process ─────────────────────────┐
│ ClipboardWatcher ──change──▶ detect() ──▶ History (store.js)             │
│        ▲                         │                                       │
│        │ pause/sync              └──▶ Context rules ──▶ runTransform()   │
│ InlineEngine (hotkeys) ── keystroke Cmd+C/V via osascript (System Events)│
│ Tray menu · globalShortcut · IPC                                         │
└───────┬───────────────┬────────────────┬────────────────┬───────────────┘
        │ preload (contextBridge)        │                │
   App window        Palette panel    Radial panel      HUD panel
 (history, vaults,  (transform picker (vault snippets  (toast confirming
  rules, settings)   + live preview)   at cursor)       an in-line action)

src/core  (pure JS, unit tested): detect · color · json-types · markup-jsx · css · text · data · registry
```

Key decisions:

- **Electron over Swift/Tauri** keeps the whole stack in the web tech the target users already know, and lets the transform engine be plain JS that could later ship as a VS Code extension or CLI.
- **Polling the clipboard** (500 ms) because Electron exposes no pasteboard change event. Image clips are fingerprinted from a 16 px downscale to keep polling cheap.
- **Keystrokes go through `osascript`/System Events.** This needs macOS Accessibility permission. When it's missing, Shift falls back to leaving the output on the clipboard and says so.
- **Frontmost app via `lsappinfo`**, which needs no extra permission.
- **Privacy:** copies from excluded apps (password managers) and concealed/transient pasteboard types are ignored and never stored.

## 4. Transform catalog (MVP)

| Type | Transforms |
|------|-----------|
| JSON | → TypeScript interfaces · → Zod schema · pretty · minify · → CSV · → Markdown table |
| SVG | → JSX markup · → React component (TSX) · → CSS data-URI background · minify |
| HTML | → JSX |
| Color | → Tailwind class (nearest, ΔE-matched) · → Tailwind arbitrary · → HEX · → RGB · → HSL · → CSS variable |
| CSS | → Tailwind classes · → React style object |
| CSV/TSV | → JSON · → Markdown table |
| JWT | decode header + payload with exp/iat as dates |
| URL | decode · → query params JSON |
| Base64 | decode |
| Identifier / text | camelCase · PascalCase · snake_case · kebab-case · CONSTANT_CASE · slugify · JSON string literal · → Base64 |
| Image | → data URI · → `<img>` tag · → CSS background |

## 5. Roadmap

| Phase | Scope | Exit criteria |
|-------|-------|---------------|
| **1. MVP** | Transform engine plus tests, watcher, history UI, smart/palette hotkeys, radial vaults, context rules, settings, tray | `npm test` green; app runs; in-line transform works in VS Code, Figma, browser |
| **2. Hardening** | Signed + notarized `.dmg` (electron-builder), launch at login, onboarding for Accessibility, per-app hotkey overrides, export/import vaults | Installs cleanly on a fresh Mac |
| **3. Reach** | Snippet variables (`{{cursor}}`, `{{date}}`), team vault sync (Git-backed JSON), VS Code extension reusing `src/core`, Windows port | 10 pilot users, weekly active |

## 6. Pilot hypothesis (T2)

- **Hypothesis:** frontend devs will keep a clipboard tool running if it removes 3 or more context switches a day to converter sites.
- **Gating decision:** after Phase 1, dogfood for 2 weeks and put it in front of 5 frontend devs.
- **Graduate** if 3 of 5 still use it after a week. **Drop** if no one uses in-line transforms more than a few times a week.

## 7. Risks

| Risk | Mitigation |
|------|-----------|
| Accessibility permission friction | Clear onboarding, and fall back to clipboard-only mode |
| Clipboard restore loses exotic formats (files, app-private types) | Restore text/HTML/RTF/image. Document the limitation. Setting to skip restore. |
| Polling cost on large images | Cheap fingerprint, configurable interval |
| Detection false positives (e.g. Base64 vs. words) | Conservative heuristics, and the user can always pick a transform manually |
| Hotkey conflicts | All hotkeys configurable. Registration failures shown in Settings. |
