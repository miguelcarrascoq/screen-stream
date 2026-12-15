# Espejo QM43C

Espejo sends a Mac or Windows screen over WebRTC and plays it full screen in the browser of a Samsung QM43C (Tizen 7.0). The page on the TV is only the player.

You can share the whole monitor or a single window. With a window, the rest of the desktop never reaches the TV, so you can keep working in other apps on top.

## Download

The current release is [v1.1.0](https://github.com/miguelcarrascoq/screen-stream/releases/latest). The version history is in [RELEASE.md](RELEASE.md). Versions follow [Semantic Versioning](https://semver.org/).

- [Espejo 1.1.0 for Apple Silicon](https://github.com/miguelcarrascoq/screen-stream/releases/download/v1.1.0/Espejo-1.1.0-arm64-mac.zip)
- [Espejo 1.1.0 for Intel Macs](https://github.com/miguelcarrascoq/screen-stream/releases/download/v1.1.0/Espejo-1.1.0-x64-mac.zip)
- [Espejo 1.1.0 for Windows (64-bit installer)](https://github.com/miguelcarrascoq/screen-stream/releases/download/v1.1.0/Espejo-Setup-1.1.0.exe)

Unzip the Mac archive and open `Espejo.app`. The Mac builds are signed with a Developer ID Application certificate and notarized, so Gatekeeper opens them. Grant Screen Recording to **Espejo**, not to Electron.

The Windows installer is not code-signed. SmartScreen warns the first time; continue with More info → Run anyway. An Apple certificate cannot sign a Windows executable.

## Requirements

- macOS, or Windows 10, with Node.js 22 or newer if you run from source
- The computer and the QM43C on the same local network (Ethernet on the TV when you can)
- On macOS, Screen Recording permission. Windows does not ask for that permission

## Run from source

```bash
npm install
npm start
```

The console prints one address for each local IPv4, in the system language. For example:

```text
Open this URL on the TV:
  http://192.168.1.23:9477/v/482913/
```

Open it in the QM43C browser. In the control window choose **Entire screen** or **One window** and start sharing. **Smooth** (1280×720 at 30 fps) is the low-latency preset. **Sharp** raises that to 1080p30.

## One window

Choose **One window**, select the window, and share it. On the TV it fills the screen. If the aspect ratio does not match, you get bars, and the app is not cropped.

That window has to stay open and not minimized. If it is minimized, the TV gets no picture. Other windows can cover it on the desktop: they are not part of the image. The pointer is visible when it is over the shared window.

You cannot merge every window of a program into one picture. You pick one.

When you share the whole monitor, the control window is visible too if it sits on top. Check the box to hide it when sharing starts. Command+Shift+M on the Mac, or Ctrl+Shift+M on Windows, shows it again. When you share a single window, that checkbox is unnecessary: the control window is not part of the capture.

## Language

English is the default. If Windows or macOS is set to Spanish (`es`, `es-CL`, `es-419`, or any other `es*`), the control window opens in Spanish. The **English / Español** selector stores the choice on that computer and stops following the system language.

The TV has no selector. It uses the browser language: Spanish when the television is set to Spanish, English otherwise.

## Rebuilding the binaries

`npm run dist:mac` writes `dist/Espejo-<version>-arm64-mac.zip` (Apple Silicon) and `dist/Espejo-<version>-x64-mac.zip` (Intel). `<version>` is the `version` field in `package.json`. Each zip contains `Espejo.app`. `npm run dist:win` writes `dist/Espejo-Setup-<version>.exe`, the 64-bit Windows installer. A `feat` commit bumps the minor version, and `fix` or `perf` bumps the patch. The commit-msg hook records that entry in [RELEASE.md](RELEASE.md). `docs`, `chore`, and `test` commits do not change the version.

Those files are not committed. Apple signing has to happen on a Mac that has the **Developer ID Application** certificate in the keychain, followed by notarization. A developer account on its own does not sign the file.

```bash
export CSC_NAME="Your Name (TEAMID)"
export APPLE_ID="your-apple-id"
export APPLE_APP_SPECIFIC_PASSWORD="your-app-specific-password"
export APPLE_TEAM_ID="YOUR_TEAM_ID"
npm run dist:mac
npm run dist:win
```

Create the app-specific password at appleid.apple.com → Sign-In and Security → App-Specific Passwords. The Apple ID has to be a member of the team that owns the Developer ID certificate.

## Permission on the Mac

The first capture asks for Screen Recording. If no picture arrives:

1. System Settings → Privacy & Security → Screen Recording
2. Enable Espejo, or Electron, or the terminal you used for `npm start`
3. Quit the app and open it again

Windows has no equivalent step.

Audio is not sent. Mixing audio and video in the TV browser grows the buffer and the latency.

## On the QM43C

The TV browser is Chromium 94 (firmware may update it). Open the built-in browser, enter the URL from the console, and leave that page on screen. The video fills the viewport. Any key or tap requests full screen, in case the browser was not already there.

The last part of the URL is a six-digit code, not a long secret. Without that code the page does not exist, so another computer on the network cannot see the picture just by knowing the port.

## What this optimizes for

- Video only, H.264, no mDNS candidates (the TV does not resolve `*.local`)
- No STUN or TURN servers: the connection is direct on the LAN
- A 30 fps cap and scale-down, so the QM43C decoder does not pile up frames
