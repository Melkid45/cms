# Harbstone phone app

The admin (`https://admin.harbstone.app`) as an app for clients and their staff. The screens are the website's own, so a change of the CMS needs no new version of the app. The app itself adds what a browser cannot do.

## Android (`android/`, plain Java, package `app.harbstone.crm`)

- `MainActivity`: one web view for the admin host only. Websites, calls, WhatsApp and maps open in their own apps; photo upload, downloads, "no connection" screen.
- `PositionService`: foreground service that sends the courier's position every 30 s, also with the screen off (`POST /api/builder/deliveries` or `/order-flow`, action `position`, with the sign-in of the web view). The server ends it: 409 after the order is handed over. A notification shows that it works and has "Switch off".
- `AppLock`: fingerprint, face or the phone code before the screens are shown (switch on "Phone app"; asked at the start and after a minute away). The account stays signed in underneath; "Sign in with password" signs it out. Android 8+.
- Web ↔ app: `window.HarbstoneApp` (only on our own pages), web side in `admin/src/components/admin/phone-bridge.ts`.
- Clients and staff stay signed in for 30 days in the app (`sessionSeconds` in `lib/builder/auth.ts`), the owner 12 hours.
- Build: `bash ../../../.run/app/build.sh apk|bundle` (outside the repository). The upload key is in `.secrets/android/`, never in git.
- Raise `versionCode` for every upload to Google Play.

## Not yet

- iPhone app (needs an Apple developer account and a Mac in the cloud), a test on real phones.

Version 1.2 (2026-12-24): microphone for voice answers, only for the admin's own pages (`onPermissionRequest` in `MainActivity.java`).

Version 1.3 (2026-12-25, not released): notifications through Firebase (`PushService.java`, server `admin/src/lib/builder/fcm.ts`, env `CMS_FCM_KEY`). The build takes the values from `google-services.json` (`HARBSTONE_FIREBASE`, outside the repository). Tested with the real Firebase on an emulator 2026-12-25; the courier position now asks for the precise mode (the power-saving one never switched the GPS on). Emulator, demo build and the Google Play video: `.run/app/emulator.sh`, `emu.mjs`, `position-video.mjs`.
