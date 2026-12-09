# TenantHub on Google Play (Android)

The Android app is a **Trusted Web Activity (TWA)**: a small Android wrapper that opens
https://www.tenant-hub.app full screen, with no browser bar. Every update to the website shows
in the app immediately — the app only needs a new Play release if the icon, name or package changes.

What the website already provides:
- Web app manifest (`app/manifest.ts`): name, icons (incl. maskable 512), `id`, `start_url`, `scope`, standalone display.
- Service worker (`public/sw.js`) and offline page.
- `/.well-known/assetlinks.json` — filled from two Vercel environment variables (below).
- `/privacy` (Privacy Policy) and `/delete-account` (account deletion) — both required by Play.

## 1. Build the app package (≈10 minutes, no software to install)

1. Open **https://www.pwabuilder.com**, enter `https://www.tenant-hub.app`, click **Start**.
2. Click **Package For Stores → Android → Generate Package**. Use:
   - Package ID: `app.tenanthub.twa` (cannot be changed after the first upload)
   - App name: `TenantHub` · Launcher name: `TenantHub`
   - Host: `www.tenant-hub.app` · Start URL: `/`
   - Signing key: **Create new** (fill in your name/organization)
3. Download the zip. It contains the `.aab` (upload this to Play), a `.apk` (to test on a phone),
   **`signing.keystore` + `signing-key-info.txt`** and `assetlinks.json`.
   **Keep the keystore and its passwords safe (e.g. a password manager + a backup).**
   You need them for every future update.

## 2. Connect the website to the app

From the zip's `assetlinks.json` (or `signing-key-info.txt`) copy the SHA-256 fingerprint, then in
**Vercel → rod-ja → Settings → Environment Variables (Production)** add:

| Name | Value |
|---|---|
| `ANDROID_PACKAGE_NAME` | `app.tenanthub.twa` |
| `ANDROID_SHA256_FINGERPRINTS` | the fingerprint, e.g. `AB:CD:…` (32 pairs) |

Redeploy. Check https://www.tenant-hub.app/.well-known/assetlinks.json shows them.

After the first upload to Play (step 3), Google re-signs the app. Copy **Play Console → your app →
Test and release → App integrity → App signing key certificate → SHA-256** and add it to
`ANDROID_SHA256_FINGERPRINTS` after a comma, then redeploy. Without it the app shows a browser bar.

## 3. Google Play Console

1. Create a developer account at https://play.google.com/console (one-time US$25; identity
   verification). New personal accounts must run a **closed test with at least 12 testers for
   14 days** before production — organization accounts don't.
2. **Create app**: name TenantHub, default language English, App, Free.
3. **App content** (all required):
   - Privacy policy: `https://www.tenant-hub.app/privacy`
   - App access: give reviewers a demo landlord login and a demo tenant phone + PIN.
   - Ads: No ads.
   - Content rating questionnaire (Business/Productivity; no user-generated public content).
   - Target audience: 18+.
   - Data safety: see the table below.
   - Account deletion: `https://www.tenant-hub.app/delete-account`
   - Financial features: the app shows rent bills and payment proofs; it does **not** process payments.
4. **Store listing**: short description, full description, 512×512 icon (`public/icon-512.png`),
   1024×500 feature graphic, at least 2 phone screenshots.
5. **Testing → Closed testing**: upload the `.aab`, add testers (emails), roll out.
   After the 14 days, **Production → Create release** with the same `.aab` (or a newer one).

### Data safety answers (match the Privacy Policy)

| Data type | Collected | Shared | Purpose | Optional |
|---|---|---|---|---|
| Name, email, phone | Yes | No (service providers don't count as sharing) | App functionality, account management | No |
| Photos (payment proofs, repair photos, IDs) | Yes | No | App functionality | Yes |
| Files and docs (leases, receipts) | Yes | No | App functionality | Yes |
| Messages (in-app messages) | Yes | No | App functionality | Yes |
| Financial info (rent/bill amounts, payment records) | Yes | No | App functionality | No |

Encrypted in transit: **Yes**. Users can request deletion: **Yes** (link above).

## Updating the app later
Website changes need nothing. For a new icon/name: generate again in PWABuilder **with the same
package ID and the existing keystore** ("Use mine"), bump the version, upload the new `.aab`.
