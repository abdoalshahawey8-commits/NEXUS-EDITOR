# NEXUS EDITOR

Android-first Arabic collage editor built with Expo SDK 54, React Native, and TypeScript.

## Current implementation (0.4.0)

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
- Native Android MP4 export for the collage canvas, 720p/1080p, 30/60 FPS.
- Native video-frame rendering for video layers and first-audio-track muxing.
- Unsigned release APK support through GitHub Actions; signed release requires repository signing secrets.
- Native on-device ML Kit selfie cutout support.
- Video and audio imports represented in project timeline tracks.
- Native export currently renders the collage composition. It does not yet composite imported video clips or audio tracks.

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

- Video clips and audio tracks are represented in the timeline but are not yet composited into native MP4 export.
- Animated text and advanced transitions are still limited to the collage preview.
- Project data and imported image copies remain inside this app's private storage; uninstalling the app removes them.
- Validation on a physical Samsung Galaxy A16 and Android APK generation are still required.