# Mechvibes Reborn

Simple keyboard sound app rebuilt from Electron to Tauri.

Authors: Hai Nguyen and quomy

## Why Tauri

Electron is powerful, but it is heavy for a small tray utility. Tauri keeps the
web UI, uses the system webview, and gives the app a smaller and faster desktop
shell for autostart, tray usage, global key listening, and updates.

## Development

```sh
bun install
bun run tauri dev
```

## Build

Build for the current system:

```sh
bun run tauri build
```

Quick unpackaged binary:

```sh
bun run tauri build --no-bundle
```

Platform notes:

- Windows: build on Windows. Installers are created in `src-tauri/target/release/bundle`.
- macOS: build on macOS with Xcode Command Line Tools installed.
- Linux: build on Linux with the Tauri system dependencies for your distro installed.

## FastBuild Releases

`.github/workflows/fastbuild.yml` builds Windows, macOS, and Linux installers
with `bun run tauri build`.

On push to `main` or `master`, the workflow checks `package.json` and
`src-tauri/tauri.conf.json`. If their versions match and release `vX.Y.Z` does
not exist yet, it creates the tag and publishes the installers to GitHub
Releases.

## Custom Sound Packs

The app creates `MechvibesPacks` in the user data directory. On Windows that is:

```txt
%APPDATA%\MechvibesPacks
```

Drop `.zip` sound packs there. The app watches the folder and reloads the list
automatically.
