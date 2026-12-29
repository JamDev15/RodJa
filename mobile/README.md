# TenantHub for Android (Expo)

A native React Native app for landlords and tenants. It talks to the website's
API at https://www.tenant-hub.app — sign-in goes through `/api/auth/mobile`,
which issues the same session token the website uses, so every existing API
route and permission check applies unchanged.

It replaces the old Trusted Web Activity on the **same Play listing**
(`app.tenanthub.twa`), so the closed test, testers and store listing carry over.

## What's in it

| Tenants | Owners and staff |
|---|---|
| Bills by month and what's due now | This month: collected, unpaid, overdue, who still owes |
| Pay: pick bills, see GCash/Maya/bank details and QR, send a photo of the receipt | Review payment proofs: approve or send back with a reason |
| Messages with the office (with photos) | Tenants list with call / text |
| Report repairs and follow their status | Messages with tenants |
| Account, privacy, delete account | Account; other tools open on the website |

Plans and prices are not shown in the app (Play only allows selling a digital
subscription through Play Billing). Owners manage their plan on the website.

## Before the first build

1. **Deploy the server changes** on this branch (merge to `main`, Vercel deploys).
   The app can't sign in until `/api/auth/mobile` is live.
2. **Expo account:** create one at https://expo.dev, then in this folder run
   `npx eas-cli@latest login` and `npx eas-cli@latest init` (links the project; it
   adds `extra.eas.projectId` to `app.json` — commit that).
3. **Signing key.** Play accepts updates only when signed with the same *upload
   key* as version 1 — the `signing.keystore` from the PWABuilder zip. Put it in
   this folder and create `credentials.json` next to it (both are git-ignored):

   ```json
   {
     "android": {
       "keystore": {
         "keystorePath": "signing.keystore",
         "keystorePassword": "…",
         "keyAlias": "…",
         "keyPassword": "…"
       }
     }
   }
   ```

   The alias and passwords are in PWABuilder's `signing-key-info.txt`.
   **Lost the keystore?** Play Console → Test and release → App integrity →
   App signing → *Request upload key reset*, and use a new key.

## Build and upload

```bash
cd mobile
npm ci
npm run typecheck && npm run lint
npx eas-cli@latest build -p android --profile production   # makes the .aab
```

Download the `.aab` from the build page, then in Play Console:
**Test and release → Closed testing (Alpha) → Create new release → Upload**.
Testers get it as an update to the same app.

To try it on a phone first: `npx eas-cli@latest build -p android --profile preview`
makes an `.apk` you can install directly.

## Next releases

Bump `version` and `android.versionCode` in `app.json` (each upload needs a
higher `versionCode`), build, upload. Text and screen fixes that don't add
native libraries can also ship with `eas update` without a Play review.

## Develop

```bash
npm start            # then open in a development build
npm run typecheck
npm run lint
```

Point the app at another server by changing `extra.apiUrl` in `app.json`.
