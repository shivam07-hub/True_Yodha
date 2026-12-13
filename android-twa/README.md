# Myro Android TWA — build runbook

Trusted Web Activity wrapper of the PWA (himyro.com), for Play Store. Path A
per CLAUDE.md backlog #9 (TWA over full native rewrite).

## State (2026-12-13)

- `manifest.webmanifest`, service worker, offline shell, maskable icon — live on `main` (`himyro.com`), verified reachable.
- `frontend/public/.well-known/assetlinks.json` — filled with the permanent upload-key SHA-256 (`E9:55:DD:82:49:69:E4:82:99:F4:EE:01:2A:27:40:72:B0:53:7E:A5:26:DB:DD:07:2C:71:62:47:44:CF:66:5C`).
- `twa-manifest.json` — Bubblewrap config with `"startUrl": "/market?shell=android"`, package `com.himyro.app`.
- Permanent upload keystore stored offline (outside git) at `~/Myro-local/android/himyro-upload.keystore` (`chmod 600`; alias `himyro-upload`, PKCS12 RSA 2048, valid 25y). Back up to your password manager!

Play Console uses **Play App Signing** — this is only the *upload* key, not
Google's app-signing key. If it's ever lost, Google support can reset it;
it is not the permanent app identity. Lower stakes than a classic keystore,
still don't leak it.

## Remaining steps to a signed `.aab`

1. `main` merge (assetlinks fingerprint must be live before Android will
   trust the TWA — no URL bar fallback).
2. Confirm `https://www.himyro.com/.well-known/assetlinks.json` serves the
   real fingerprint (not the placeholder) once merged + deployed.
3. Somewhere with Android SDK + JDK 17 (this sandbox has JDK only, no SDK —
   full SDK is a multi-GB download not worth doing headless here):
   ```
   cd android-twa
   cp <keystore-from-password-manager> ./android.keystore
   npx @bubblewrap/cli build
   ```
   Reads `twa-manifest.json` in this dir, produces `app-release-bundle.aab`.
4. Real device / authed mobile QA (CLAUDE.md #9 step 2) — do this before
   upload, not after, so bugs don't land in Play reviews.
5. Play Console ($25 one-time) → upload `.aab` → store listing (screenshots,
   description, privacy policy = himyro.com/privacy) → content rating →
   submit.
6. Post-launch: FCM push (`device_tokens` + `/push/register`, v2 prereq #3)
   — the actual retention hook. Not a launch blocker.

## Why manual keytool, not `bubblewrap init`

`@bubblewrap/cli` (current npm version, run via `npx`) opens an inquirer
wizard even for `--version`. Under a piped/non-interactive stdin it throws
`Error [ERR_USE_AFTER_CLOSE]` after the first answer — an inquirer/Node 24
readline incompatibility, not a bubblewrap misconfiguration. `keytool` is
the actual JDK tool bubblewrap's wizard would have shelled out to anyway;
calling it directly with `-dname`/`-storepass`/`-keypass` flags is fully
scriptable and produces an identical PKCS12 keystore.
