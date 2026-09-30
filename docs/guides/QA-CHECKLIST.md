---
title: "Shift: manual QA checklist"
type: guide
component_type: guide
version: 1.0.0
status: draft
created: '2026-09-30'
updated: '2026-09-30'
tags:
- guide
- qa
---
# Shift Tect: manual QA checklist

Run on the built app (`dist/mac-arm64/Shift Tect.app` or the installed DMG), not `npm start`, so login-item and permission behavior is real. Use a Mac with no previous Shift Tect data (delete `~/Library/Application Support/Shift Tect` first; that removes its own history, so only on a test Mac).

## First run

- [ ] Onboarding appears; the menu bar shows ⇧.
- [ ] Step 2: “Open System Settings” opens the Accessibility pane. After you switch Shift on, the step turns green by itself.
- [ ] Step 3: “Copy sample”, then ⌃⌥P shows the palette with JSON transforms.
- [ ] “Start Shift when I log in” checked (signed build only). Log out and in: Shift is in the menu bar, no window opens.
- [ ] License screen shows “14 days left”; the sidebar and menu-bar item agree.

## In-place paste (P1.13): select text, press the hotkey

For each app: select the text, press **⌃⌥S**, confirm the result replaces the selection and your previous clipboard comes back.

| App | JSON → TS | SVG → JSX | Hex → Tailwind | Notes |
|-----|-----------|-----------|----------------|-------|
| VS Code | ☐ | ☐ | ☐ | |
| Chrome (textarea, e.g. GitHub comment) | ☐ | ☐ | ☐ | |
| Figma (copy SVG from a layer) | n/a | ☐ | ☐ | test the context rule too |
| Notion | ☐ | ☐ | ☐ | |
| Terminal | ☐ | n/a | n/a | may need “paste” via ⌘V |

- [ ] ⌃⌥P palette: pick a transform, result pastes in place; Esc cancels and restores the clipboard.
- [ ] ⌃⌥Space radial: press 1–8 to paste a snippet, Tab switches vault, Esc closes.
- [ ] With nothing selected, hotkeys act on the current clipboard.
- [ ] Without Accessibility granted, results land on the clipboard and the toast says so.
- [ ] Copy from 1Password (or another ignored app): nothing appears in History.

## Trial and license

- [ ] `node scripts/license.js issue you@example.com` → paste in License → “Licensed to you@example.com”; sidebar trial line disappears.
- [ ] Garbage key → clear error, trial untouched.
- [ ] Expire the trial (quit Shift Tect, set `trialStartedAt` in `~/Library/Application Support/Shift Tect/shift-license.json` to 20+ days ago, relaunch): hotkeys show “Trial ended…” and open the License screen, context rules stop firing, History still records, banner shows on every screen.
- [ ] Entering a valid key unlocks everything immediately, no restart.
- [ ] “Remove license from this Mac” returns to the trial/expired state.

## Install

- [ ] DMG opens, drag to Applications works, app icon looks right.
- [ ] Signed build opens with no Gatekeeper warning; `spctl -a -vv "/Applications/Shift Tect.app"` says “accepted, Notarized Developer ID”.
- [ ] Quit from the menu bar, relaunch: history, vaults and settings persist.
