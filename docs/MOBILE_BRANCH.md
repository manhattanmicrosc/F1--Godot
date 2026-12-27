# Mobile Branch & Tauri Android Build Guide

Redline GP keeps desktop installers (Linux `.deb`/`.AppImage`, Windows `.msi`/`.exe`) on tagged releases (`v*`) and builds Android APKs from the dedicated `mobile` branch via `.github/workflows/build-installers.yml`.

## 1. Create and push the `mobile` branch

From your repository root:

```bash
git checkout -b mobile
git push -u origin mobile
```

Every push to `mobile` triggers the `build-android` job in GitHub Actions and uploads the APK artifact under **Actions -> Build Cross-Platform Installers -> Artifacts -> `redline-gp-android-apk`**.

To trigger either desktop or Android builds manually without pushing a tag or branch, open **Actions -> Build Cross-Platform Installers -> Run workflow** and select `all`, `desktop`, or `android`.

## 2. Keeping `mobile` synced with `main`

```bash
git checkout mobile
git merge main
git push origin mobile
```

## 3. Building Android APK locally

Prerequisites:
- Node.js LTS
- Rust stable (`rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`)
- Java 17 (Temurin or OpenJDK)
- Android SDK (`ANDROID_HOME` / `ANDROID_SDK_ROOT`) and NDK (`NDK_HOME`)

Commands:

```bash
npm ci
npx tauri icon public/icon.png
npx tauri android init
npx tauri android build --apk
```

Output APKs are written under `src-tauri/gen/android/app/build/outputs/apk/`.

## 4. Mobile controls & layout

- **Touch controls** default to `Auto` (shown automatically on touch devices) and can be switched between `Auto`, `On`, and `Off` in **Settings -> P1 Controls -> Touch**.
- Controls support simultaneous multi-touch steering, braking, throttle, DRS, ERS, Pit, and Camera toggles with safe-area notch padding.
- Commentary switches to a compact top-center ticker on small viewports so touch pedals remain unobstructed.
