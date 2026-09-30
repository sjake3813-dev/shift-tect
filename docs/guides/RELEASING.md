---
title: "Shift: building and releasing the installer"
type: guide
component_type: guide
version: 1.0.0
status: draft
created: '2026-09-30'
updated: '2026-09-30'
tags:
- guide
- release
---
# Shift Tect: building and releasing the installer

## Build an unsigned installer (anyone, no Apple account)

```bash
npm install
npm test
npm run dist:unsigned        # this Mac's architecture → dist/Shift-Tect-<version>-arm64.dmg
npm run dist:unsigned:all    # Apple silicon + Intel
```

Unsigned builds are fine for a handful of trusted testers. macOS blocks the first launch. Tell testers to do this once:

1. Drag Shift Tect to Applications.
2. Right-click Shift Tect → **Open** → **Open** (or, in Terminal: `xattr -dr com.apple.quarantine "/Applications/Shift Tect.app"`).
3. Allow Accessibility when Shift Tect asks.

Two things do not work in unsigned builds: **Start at login** (macOS refuses login items from unsigned apps) and Gatekeeper's silent open. Both work once the app is signed.

## Signed and notarized build (needs an Apple Developer ID)

Shift Tect can be signed by whoever holds the Apple Developer membership (the CODITECT owner). The bundle ID `com.coditect.shifttect` in `package.json` (`build.appId`) is tied to that membership. Change it if the owner prefers another one, before the first signed release.

**Option A: the owner builds it (simplest).**

1. Owner gets the repo and runs `npm install`.
2. Owner has a **Developer ID Application** certificate in their login keychain (Xcode → Settings → Accounts → Manage Certificates), which electron-builder finds automatically.
3. Owner creates an app-specific password at appleid.apple.com and runs:

```bash
export APPLE_ID="owner@example.com"
export APPLE_APP_SPECIFIC_PASSWORD="xxxx-xxxx-xxxx-xxxx"
export APPLE_TEAM_ID="ABCDE12345"
npm run dist
```

electron-builder signs with hardened runtime (entitlements in `build/entitlements.mac.plist`), submits to Apple for notarization, staples the ticket and writes `dist/Shift-Tect-<version>-arm64.dmg` and `-x64.dmg`.

**Option B: build here, owner only signs.** Send the owner `dist/mac-arm64/Shift Tect.app` and have them run `codesign --deep --force --options runtime --entitlements build/entitlements.mac.plist --sign "Developer ID Application: NAME (TEAMID)" "Shift Tect.app"`, then notarize with `xcrun notarytool`. More manual, use only if the owner does not want the source.

Never put the Apple ID password, certificate or `.p12` in the repo or in chat. The owner types them in their own terminal.

## Before every release

- [ ] `npm test` passes.
- [ ] `docs/guides/QA-CHECKLIST.md` walked through on the built app.
- [ ] Bump `version` in `package.json`.
- [ ] `src/main/product.js` has the right `purchaseUrl` / `supportEmail`.
- [ ] Private license key backed up (`~/.shift-license/private.pem`).

## Not built yet

- **Auto-update.** Needs a place to host releases (GitHub Releases or S3) and `electron-updater`. Until then, testers re-download the DMG.
- **Windows/Linux.** The in-place paste and app detection are macOS-only today.
