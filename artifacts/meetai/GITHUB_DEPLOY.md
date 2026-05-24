# MeetAI — GitHub & Capacitor Build Guide

This is a Capacitor-compatible web app. Push the source to GitHub, then wrap it
with Capacitor on your own machine to produce an Android APK or iOS IPA.

---

## Step 1 — Get the source code

**Option A — Download from Replit**
1. In Replit, click the three-dot menu → **Download as zip**
2. Extract the zip on your machine

**Option B — Push to GitHub from Replit**
1. Open the **Git** tab in the Replit sidebar (the branch icon)
2. Connect your GitHub account if prompted
3. Create a new repo and push — Replit handles the rest

---

## Step 2 — Install dependencies locally

You need **Node 20+** and **pnpm 9+** on your machine.

```bash
npm install -g pnpm
pnpm install
```

---

## Step 3 — Build the web assets

```bash
cd artifacts/meetai
pnpm build
```

This outputs the compiled app to `artifacts/meetai/dist/public/`.

---

## Step 4 — Set your Groq API key

Create `artifacts/api-server/.env`:

```
GROQ_API_KEY=your_groq_api_key_here
SESSION_SECRET=any_random_string
PORT=8080
```

Get a free Groq key at https://console.groq.com

---

## Step 5 — Add Capacitor platforms

```bash
cd artifacts/meetai
npx cap add android
npx cap add ios          # macOS only
npx cap sync
```

---

## Step 6 — Build Android APK

You need **Android Studio** installed.

```bash
npx cap open android
```

Inside Android Studio:
- **Build → Generate Signed Bundle / APK**
- Choose APK, create a keystore, build
- The APK will be at `android/app/release/app-release.apk`

Or build from command line (requires Android SDK):

```bash
cd android
./gradlew assembleRelease
```

---

## Step 7 — Build iOS IPA (macOS only)

You need **Xcode 15+**.

```bash
npx cap open ios
```

Inside Xcode:
- Select a real device or Generic iOS Device
- **Product → Archive**
- **Distribute App → Ad Hoc** or **App Store Connect**

---

## Permissions required

**Android** (`android/app/src/main/AndroidManifest.xml` — auto-added by Capacitor):
- `CAMERA`
- `RECORD_AUDIO`
- `INTERNET`
- `MODIFY_AUDIO_SETTINGS`

**iOS** (`ios/App/App/Info.plist` — add these manually):
```xml
<key>NSCameraUsageDescription</key>
<string>MeetAI needs camera access for video calls</string>
<key>NSMicrophoneUsageDescription</key>
<string>MeetAI needs microphone access for calls and AI voice input</string>
```

---

## Notes

- WebRTC works on Android Chrome/WebView and iOS Safari/WKWebView
- Screen sharing is desktop/Android only (iOS WKWebView blocks `getDisplayMedia`)
- Speech recognition (wake word, transcription) requires Chrome or Edge
- The API server (`artifacts/api-server`) must be deployed separately (e.g. Railway,
  Render, Fly.io) so the mobile app can reach the AI endpoints
- Update the API base URL in `lib/api-spec/openapi.yaml` → `servers[0].url`
  to point to your deployed API before building the mobile app
