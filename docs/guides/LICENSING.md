---
title: "Shift: trial and license keys"
type: guide
component_type: guide
version: 1.0.0
status: draft
created: '2026-09-30'
updated: '2026-09-30'
tags:
- guide
- licensing
---
# Shift Tect: trial and license keys

## How it works

- **14-day trial**, starting the first time Shift Tect runs. Stored in `~/Library/Application Support/Shift Tect/shift-license.json`. The clock never runs backwards, so changing the system date does not extend it.
- **After the trial**, Shift keeps recording history and keeps vaults and rules safe, but the hotkeys (smart transform, palette, vault radial), context rules and the in-app Transform buttons are locked. A banner and the menu-bar item point to **License**.
- **License keys** are Ed25519-signed and verified offline against the public key in `src/main/license-public-key.js`. No license server is needed, so any storefront can sell them. Format: `SHIFT-<payload>.<signature>`, about 150 characters.

## Your signing key

`node scripts/license.js init` created the keypair once:

| File | Purpose |
|------|---------|
| `~/.shift-license/private.pem` | **Secret.** Signs keys. Not in the repo. Back it up (password manager or an encrypted drive): if you lose it you cannot issue keys that the shipped app accepts. |
| `src/main/license-public-key.js` | Public half, compiled into the app. Safe to commit. |

If the private key leaks, anyone can mint keys. Rotating means generating a new pair, replacing the public key, and shipping an update, which invalidates all keys issued so far. Guard it.

## Issuing a key

```bash
node scripts/license.js issue buyer@example.com     # prints the key
node scripts/license.js verify SHIFT-…              # sanity check
```

Send the key to the buyer. They paste it under **License → Have a license key?**

## Selling: three ways to hand out keys

1. **Manual (start here).** Buyer pays through a storefront payment link or invoice, you run `issue` and email the key. Fine for the first tens of sales and for pilot testers.
2. **Semi-automatic.** Use a merchant-of-record storefront (Lemon Squeezy or Paddle: they handle sales tax/VAT). Their webhook calls a small serverless function that runs the same signing code and emails the key. Not built yet.
3. **Storefront-issued keys.** Their built-in key generator plus an online activation check. Would replace the offline scheme with an API call in `src/main/license.js` (`activate`).

Set `purchaseUrl`, `priceLabel` and `supportEmail` in `src/main/product.js` to show a **Buy** button and a contact line in the License screen.

## Known limits (by design)

Offline keys can be shared between people, and a determined user can edit the app to skip the check. That is normal for indie Mac utilities. The trial clock and key checks stop casual sharing and clock tricks, not reverse engineering. Do not spend effort on stronger DRM until sales justify it.
