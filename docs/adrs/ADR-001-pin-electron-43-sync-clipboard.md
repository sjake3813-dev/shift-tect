---
title: "ADR-001: Pin Electron to 43.x (synchronous clipboard API)"
type: adr
component_type: adr
version: 1.0.0
status: active
created: '2026-09-26'
updated: '2026-09-26'
tags:
- adr
---
# ADR-001: Pin Electron to 43.x (synchronous clipboard API)

**Status:** Accepted · **Date:** 2026-09-26

## Context

Shift was first scaffolded on Electron 44.4.5. A live test showed the clipboard watcher recording nothing. In Electron 44 the main-process `clipboard` module became a W3C-style async API:

- `readText()` / `writeText()` return Promises
- `read()` / `write()` work with `ClipboardItem[]` and `Blob`s
- `readImage`, `readHTML`, `readRTF`, `availableFormats` and `writeImage` were removed

A runtime probe on 44.4.5 showed that text and HTML work through the new API. Writing an `image/png` `Blob` did nothing, though: it didn't change the pasteboard and raised no error. Image clips and clipboard restore are core features, so that is a blocker.

Electron 43.7.5 still ships the full synchronous API (`readImage`, `writeImage`, `readHTML`, `availableFormats`, `has(<UTI>)`).

## Decision

Pin `electron` to exactly `43.7.5` in `devDependencies`.

## Consequences

- Watcher, in-line engine and restore logic stay simple and synchronous. All are covered by `tests/unit/main-process.test.js` using a fake clipboard.
- **Follow-up (Phase 2):** put the clipboard behind a small adapter (`readSnapshot`, `writeSnapshot`, `readText`, `writeText`, `has`) so an async implementation can be dropped in for Electron ≥ 44 once image writes via `ClipboardItem` are verified.
- On macOS, `clipboard.has()` takes raw pasteboard type IDs (e.g. `org.nspasteboard.ConcealedType`). That is what the privacy check relies on, and it was verified by a probe on 43.7.5.
