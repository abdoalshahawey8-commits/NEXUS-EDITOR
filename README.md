# NEXUS EDITOR

Android-first Arabic collage editor built with Expo SDK 54, React Native, and TypeScript.

## Current implementation (0.3.0)

- Arabic-first RTL home dashboard with project creation and recent projects.
- Local project persistence, autosave, rename, duplicate, and delete.
- Collage canvas with image import, text, paper, pins, and strings.
- Drag layers; resize, rotate, and adjust opacity; reorder, hide, lock, duplicate, and delete layers.
- Six visual starting styles and 16:9, 9:16, and 1:1 canvas ratios.
- Imported images are copied into the app's local project storage.
- Import and local playback of video files (preview only).
- Per-layer keyframes for position, scale, rotation, and opacity with smooth interpolation and scene preview.
- Smart Layout presets that visibly redistribute every layer.
- One-click motion presets, a Motion Presets panel, and virtual camera push/pan keyframes.
- Layer Parenting to move child layers with a parent.
- Style Generator presets for clean, scrap, vintage, and editorial looks.
- Template Browser with eight editable starting compositions.
- Asset Library with reusable paper, sticker, frame, text, doodle, and shape elements.
- Timeline clip data for image and text layers, connected to project persistence.
- Auto Cutout is shown as a capability check and is not claimed until on-device segmentation is available.

Video editing, project-linked video tracks, audio tracks, animated templates, and MP4 export are **not implemented**. This repository does not yet produce a release APK or claim export support.

## Run locally

```sh
npm ci
npm run typecheck
npm start
```

Open the project in Expo Go on an Android device or emulator. Media permissions are requested when importing images.

## Build a debug APK

The `Android debug APK` GitHub Actions workflow runs Expo prebuild and Gradle `assembleDebug`, then uploads `app-debug.apk` as a workflow artifact. The APK is a debug build for testing, not a signed release.

For a local APK, install Android Studio and the Android SDK, then run:

```sh
npm ci
npx expo prebuild --platform android
cd android
./gradlew assembleDebug
```

The APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.

## Known limitations

- The collage canvas is a still-image composition surface; it has no animation or video rendering engine.
- Project data and imported image copies remain inside this app's private storage; uninstalling the app removes them.
- Validation on a physical Samsung Galaxy A16 and Android APK generation are still required.