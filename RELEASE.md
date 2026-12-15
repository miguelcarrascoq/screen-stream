# Changelog

Espejo uses [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html): `MAJOR.MINOR.PATCH`.

- **MAJOR** when a change forces people who already use it to adapt.
- **MINOR** when there is a new feature and what already worked stays the same.
- **PATCH** when a bug is fixed or a detail changes without adding a feature.

This file follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The published version is the one in `package.json`. That same string is shown in the Mac app, the Windows installer, and the control window.

A `feat` commit bumps the minor version, and `fix` or `perf` bumps the patch. The `commit-msg` hook writes the entry in this file. `docs`, `chore`, `test`, and the rest do not change the number.

## [1.3.0] - 2026-12-15

### Added

- Espejo works with any TV browser that can decode H.264 or VP8.

## [1.2.0] - 2026-12-15

### Added

- The control window uses the desktop width and the icon has a transparent background.

## [1.1.0] - 2026-12-14

### Added

- The TV link ends in a six-digit code.

## [1.0.1] - 2026-12-14

### Changed

- Espejo's own icon on macOS and Windows, in place of the Electron icon.
- The control window shows the version number.

### Fixed

- Mac builds are signed with a Developer ID and notarized. Gatekeeper opens the downloaded app without the unverified-software warning.

## [1.0.0] - 2026-12-14

### Added

- First public release.
- Sends the full monitor or a single window over WebRTC to a TV browser.
- App for Apple Silicon and for Intel, signed with a Developer ID, and a 64-bit Windows installer.
- Control window in English and Spanish. The TV follows the browser language.

### Known issues

- Apple did not notarize the Mac apps: the development team lacked a current agreement. Gatekeeper blocked the first open.
- The Windows installer is not signed. SmartScreen warns the first time.

[1.0.1]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.0.1
[1.0.0]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.0.0
[1.1.0]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.1.0
[1.2.0]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.2.0
[1.3.0]: https://github.com/miguelcarrascoq/screen-stream/releases/tag/v1.3.0
