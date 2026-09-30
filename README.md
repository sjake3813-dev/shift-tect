---
title: "Shift: context-based clipboard & asset vault"
type: guide
component_type: guide
version: 1.0.0
status: draft
created: '2026-09-26'
updated: '2026-09-26'
tags:
- guide
---
# Shift Tect: context-based clipboard & asset vault

> **Doc tier:** T2 (Pilot) · **Status:** Phase 1 MVP, working prototype on macOS · **Lead/Pilot state:** see [PROJECT-PLAN.md §6](PROJECT-PLAN.md#6-pilot-hypothesis-t2)

Shift is a macOS menu-bar app for frontend developers, UI designers and technical writers. It removes the copy → open a converter site → paste loop:

- **Auto-Type Detection.** Every copy is classified (JSON, SVG, HTML, color, CSS, CSV/TSV, JWT, URL, Base64, identifier, image) along with the app it came from. Context rules can convert a copy on the spot, e.g. *SVG copied from Figma → JSX*.
- **In-Line Transformation.** Select something in any app and press a hotkey. Shift copies the selection, converts it, pastes the result in place, then restores your clipboard.
- **Project Vaults.** Keep reusable snippets per project and open them in a radial menu at your cursor. Press 1–8 to paste, and Tab to switch vaults.

![History view](docs/screenshots/app-history.png)

| Transform palette (`⌃⌥P`) | Vault radial (`⌃⌥Space`) |
|---|---|
| ![Palette](docs/screenshots/palette.png) | ![Radial](docs/screenshots/radial.png) |

## Quick start

```bash
npm install
npm start          # menu-bar app (look for ⇧ in the menu bar)
npm run demo       # seeded sample clips/vaults in a throwaway profile
npm test           # 82 unit tests: transform engine, watcher, in-line engine, store, licensing
```

To paste in place, grant **Accessibility** when prompted (System Settings → Privacy & Security → Accessibility). In development the grant goes to the app that launched Electron (e.g. Terminal or VS Code). Without it, Shift still works but puts results on the clipboard for you to paste.

## Hotkeys (configurable in Settings)

| Hotkey | Action |
|--------|--------|
| `⌃⌥S` | **Smart transform**: convert the selection with its default (★) transform and paste it back |
| `⌃⌥P` | **Transform palette**: pick any transform, with a live preview. `⌘S` saves the selection to the active vault |
| `⌃⌥Space` | **Vault radial**: 1–8 or click to paste, Tab / ←→ to switch vault, Esc to close |
| `⌃⌥H` | Open the Shift window |

If nothing is selected, the hotkeys act on what's already on the clipboard.

## Transforms

| Detected type | Default (★) | Also |
|---|---|---|
| JSON | TypeScript interfaces | Zod schema, pretty, minify, CSV, Markdown table |
| SVG | JSX markup | React component (TSX), CSS data-URI background, minify |
| HTML | JSX | |
| Color (hex/rgb/hsl) | Tailwind class (nearest by ΔE, e.g. `bg-blue-500`, alpha → `/50`) | Tailwind arbitrary, HEX, RGB, HSL, CSS variable |
| CSS | Tailwind classes | React style object |
| CSV / TSV | JSON array (typed) | Markdown table |
| JWT | Decode header + payload, `exp` as a date | |
| URL | URL-decode | Query params → JSON |
| Base64 | Decode | |
| Identifier | camelCase | PascalCase, snake_case, kebab-case, CONSTANT_CASE, Title Case |
| Image | Data URI | `<img>` tag, CSS background |
| Any text | | JSON string literal, Base64 encode |

## Privacy

- History stays local: `~/Library/Application Support/Shift Tect/shift-data.json`, plus PNGs for image clips.
- Copies that password managers mark as concealed or transient ([nspasteboard.org](http://nspasteboard.org)) are never read into history.
- Apps listed under Settings → Privacy (1Password, Bitwarden, Keychain Access… by default) are ignored.

## Architecture

```
src/core/       pure transform engine (detect, color, json-types, markup-jsx, css, text, data)
src/main/       Electron main: clipboard watcher, in-line engine, store, hotkeys, tray, IPC
src/renderer/   app window (history/vaults/rules/settings), palette, radial, HUD
tests/unit/     node:test suites, no Electron needed
```

See [PROJECT-PLAN.md](PROJECT-PLAN.md) for the design and roadmap, and [docs/adrs](docs/adrs) for decisions.

## Known limitations

- macOS only for now. Keystrokes go through System Events and the frontmost app comes from `lsappinfo`.
- Clipboard restore covers text, HTML, RTF and images. Other formats (file references, app-private types) are not restored after an in-place paste.
- Electron is pinned to 43.x ([ADR-001](docs/adrs/ADR-001-pin-electron-43-sync-clipboard.md)).
- Installer builds exist (`npm run dist:unsigned`), but signing and notarization need an Apple Developer ID ([RELEASING.md](docs/guides/RELEASING.md)). No auto-update yet.

## Trial and licensing

14-day free trial from first launch, then a license key unlocks Shift ([LICENSING.md](docs/guides/LICENSING.md)). Build an installer with [RELEASING.md](docs/guides/RELEASING.md); verify it with [QA-CHECKLIST.md](docs/guides/QA-CHECKLIST.md).

Proprietary. © Jake Smith, all rights reserved (see [LICENSE](LICENSE)).
