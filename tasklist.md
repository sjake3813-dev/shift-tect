---
title: Shift — Task List
type: workflow
component_type: workflow
version: 1.0.0
status: draft
created: '2026-09-26'
updated: '2026-09-26'
tags:
- workflow
---
# Shift — Task List

## Phase 1 — MVP

- [x] P1.1 CODITECT project setup (symlinks, CLAUDE.md, plan, registration)
- [x] P1.2 Transform engine: detection (`src/core/detect.js`)
- [x] P1.3 Transforms: color/Tailwind, JSON→TS/Zod, markup→JSX, CSS→Tailwind, text cases, CSV/JWT/URL/Base64, image
- [x] P1.4 Unit tests for all transforms (`npm test`)
- [x] P1.5 Clipboard watcher with privacy exclusions and self-write suppression
- [x] P1.6 History + vault + rules + settings store (JSON in userData)
- [x] P1.7 In-line engine: capture selection → transform → paste → restore clipboard
- [x] P1.8 Palette panel (transform picker with live preview)
- [x] P1.9 Radial vault panel (8 slots, Tab to switch vault)
- [x] P1.10 App window: History, Vaults, Rules, Settings
- [x] P1.11 Tray menu + global hotkeys + HUD toast
- [x] P1.12 Demo mode + screenshot capture for docs
- [ ] P1.13 Manual QA of in-line paste in VS Code, Figma, Chrome, Notion (needs Accessibility granted)

**Verified 2026-09-26:** 68/68 unit tests pass (engine + watcher + in-line engine with a fake clipboard + store). Live run on Electron 43.7.5 recorded real text (JSON, color) and image copies. All 7 windows render (docs/screenshots). Not yet verified: real ⌘C/⌘V in other apps (P1.13), which needs Accessibility granted by hand.

## Phase 2 — Hardening

- [ ] P2.0 Clipboard adapter so Electron ≥ 44 (async clipboard) can replace the 43.x pin (ADR-001)
- [x] P2.1a electron-builder `.dmg` (unsigned build verified 2026-09-30: `npm run dist:unsigned`, app icon, hardened-runtime entitlements)
- [ ] P2.1b Signed + notarized build (needs the Developer ID holder; steps in `docs/guides/RELEASING.md`)
- [x] P2.2 Launch at login (setting + onboarding checkbox; takes effect in signed builds only)
- [x] P2.3 First-run onboarding: welcome, Accessibility grant with live status, try-it sample
- [ ] P2.4 Vault export/import (JSON)
- [ ] P2.5 Per-app hotkey overrides

## Phase 2.5 — Trial release

- [x] T1 14-day trial + offline Ed25519 license keys (`src/main/license.js`, 11 tests), clock-rollback guard
- [x] T2 Locked state after trial: hotkeys, context rules and in-app transforms gated; history still records
- [x] T3 License screen, sidebar/tray trial status, expired banner, key entry
- [x] T4 Key tooling: `scripts/license.js init|issue|verify` (private key in `~/.shift-license/`)
- [x] T5 Proprietary license (`LICENSE`, package.json `UNLICENSED`)
- [ ] T6 Fill in `src/main/product.js` (purchase URL, support email, price) before sending to testers
- [ ] T7 Walk `docs/guides/QA-CHECKLIST.md` on the built app (includes P1.13)
- [ ] T8 Auto-update (electron-updater + a release host) — after the first pilot round

## Phase 3 — Reach

- [ ] P3.1 Snippet variables (`{{cursor}}`, `{{date}}`, `{{clipboard}}`)
- [ ] P3.2 Git-backed team vaults
- [ ] P3.3 VS Code extension sharing `src/core`
