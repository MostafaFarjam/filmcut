# FilmCut

**English** · [فارسی](README.fa.md)

A simple video editor that runs entirely on your own device. Your files never leave your computer.

Simple like [OpenCut](https://github.com/OpenCut-app/OpenCut), capable like [FilmCraft](https://github.com/storytold/filmcraft),
with a phone-style tool strip inspired by InShot. Everything you need is on one screen; advanced controls appear only
when you select a clip.

[![Open in browser](https://img.shields.io/badge/Open-in%20your%20browser-ffb84d?style=for-the-badge&logo=cloudflare&logoColor=white)](https://filmcut.mostafa8farjam.workers.dev/)
[![Download for Windows](https://img.shields.io/badge/Download-Windows%20installer-5b8cff?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/MostafaFarjam/filmcut/releases/latest/download/FilmCut-Setup.exe)
[![Portable](https://img.shields.io/badge/Portable-no%20install-2f8a5e?style=for-the-badge)](https://github.com/MostafaFarjam/filmcut/releases/latest/download/FilmCut-Portable.exe)

Design: **neubrutalism in black & white** (thick outlines, hard shadows) with a light/dark switch.

Interface languages: **English** and **فارسی** (full right-to-left layout), switchable at any time.

> **Status: early.** The editing logic is unit-tested. The desktop app has been run and exercised end to end
> (open file, editor, export, H.264 conversion) in an automated Electron session on Linux; the Windows installer itself
> has only been built, not yet tested on a real Windows PC. Please report anything that misbehaves.

![FilmCut: editor with the InShot-style tool strip](docs/img/screenshot-light-en.png)

## Download (Windows)

| | Link |
|---|---|
| **Installer** (choose a folder, adds Desktop and Start-menu shortcuts) | [**FilmCut-Setup.exe**](https://github.com/MostafaFarjam/filmcut/releases/latest/download/FilmCut-Setup.exe) |
| **Portable** (no installation, double-click to run) | [**FilmCut-Portable.exe**](https://github.com/MostafaFarjam/filmcut/releases/latest/download/FilmCut-Portable.exe) |

These links always point to the newest version. All versions: [Releases page](https://github.com/MostafaFarjam/filmcut/releases).

1. Download **FilmCut-Setup.exe** and run it.
2. If Windows shows a blue *SmartScreen* window, click **More info → Run anyway** (the file is not code-signed, which costs money).
3. Open **FilmCut** from the Desktop or Start menu.

* 64-bit Windows. Works offline.

**Prefer the browser?** Use it online, nothing to install: **<https://filmcut.mostafa8farjam.workers.dev/>**
You can also run it locally (below) or deploy your own copy to Cloudflare.

## Extra features in the Windows app

These only exist in the desktop app, not in the browser version:

* **Open with FilmCut.** Double-click a video or audio file, use *Open with*, or drag it onto the program. If FilmCut is
  already open, the file is added to the running window.
* **Make it play everywhere.** After export, the bundled FFmpeg converts the recording to **H.264 + AAC MP4**, which plays
  on phones, social media and any player, and asks where to save it. (The browser engine records VP9, which many
  players do not accept.)
* **Native menu** (File, Edit, View, Help) with <kbd>Ctrl</kbd>+<kbd>O</kbd> import, <kbd>Ctrl</kbd>+<kbd>E</kbd> export,
  <kbd>Ctrl</kbd>+<kbd>N</kbd> new project, full screen and interface zoom.
* **Export that keeps going** while you use other windows; it keeps the screen awake and shows progress on the taskbar icon.
  The saved file is revealed in Explorer.
* Remembers the window size and position.

## What you can do

**Editing**
* Import video, photos and music (drag and drop, or choose files)
* Split, trim by dragging, delete, delete-and-close-gap, duplicate, snapping, unlimited undo/redo
* Tracks: overlay, text and audio; mute / hide / lock each; waveforms and thumbnails on clips

**InShot-style tool strip** (changes with your selection, one tool open at a time)
* Split, Speed (0.1×–4×), Volume, Filter, Adjust, Effects, Fade, Position, Crop, Mask, Green screen,
  Detach audio, Flip, Rotate, Freeze frame, Copy, Delete
* With nothing selected: Add, Text, Stickers, Canvas, Music, Voice-over

**Picture**
* Frame shapes: 16:9, 9:16, 1:1, 4:5, 3:4, 4:3, 3:2, 21:9, with optional **blurred background**
* Move / scale / rotate / opacity, flip, fit or fill; **drag directly on the preview**
* **Keyframe animation** (click the ◆ next to a value; markers appear on the clip)
* Picture-in-picture presets, crop, masks (circle, rounded, heart, star), 9 blend modes
* 8 one-click looks plus brightness, contrast, saturation, temperature, hue, sepia, blur, vignette
* **Green screen** (chroma key); effects: glitch, film grain, retro VHS

**Text and sound**
* Titles and captions in any language (Persian shaping and right-to-left supported)
* 5 built-in font styles, **your own font files**, entrance animations (slide, pop, typewriter)
* Import/export `.srt` subtitles; emoji stickers
* Voice-over recording, your own music, fades, volume, an "enhance voice" clean-up

**Saving and export**
* Autosave: close the tab or app and come back to your project, media included
* Export MP4 or WebM at 720p / 1080p / 2K / 4K and 24 / 30 / 60 fps; Share where the device supports it

## Keyboard shortcuts

Press <kbd>?</kbd> in the app to see them. The main ones:

| Key | Action |
|---|---|
| <kbd>Space</kbd> | Play / pause |
| <kbd>S</kbd> | Split at the playhead |
| <kbd>Del</kbd> / <kbd>Shift</kbd>+<kbd>Del</kbd> | Delete / delete and close the gap |
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> | Undo / redo |
| <kbd>Ctrl</kbd>+<kbd>D</kbd> | Duplicate |
| <kbd>←</kbd> <kbd>→</kbd> (+<kbd>Shift</kbd>) | Step one frame (one second) |
| <kbd>[</kbd> <kbd>]</kbd> | Trim start / end to the playhead |
| <kbd>+</kbd> <kbd>-</kbd> | Zoom the timeline |
| <kbd>Home</kbd> <kbd>End</kbd> | Jump to start / end |

## Run it from source

Requires Node.js 22 or newer.

```bash
npm install
npm run dev          # website at http://localhost:5173
npm test             # unit tests
npm run build        # website build in ./dist
npm run electron     # build, then open the desktop app
npm run dist:win     # build the Windows installer (best run on Windows)
```

Use a current Chrome, Edge, Firefox or Safari. Chrome and Edge give the full feature set.

## Publish a release

Set the new `version` in `package.json`, then push a matching tag; GitHub Actions builds the Windows `.exe` files on a Windows machine and attaches them to a release:

```bash
git tag v0.2.0
git push origin v0.2.0   # the download links above then serve the new version
```

## Put the website online with Cloudflare

The live site is at <https://filmcut.mostafa8farjam.workers.dev/> (hosted on Cloudflare Workers). It is a static site, so no server is needed.

* **Dashboard (easiest):** Workers & Pages → Create → connect this repository. Build command `npm run build`,
  output directory `dist`.
* **Command line:** `npx wrangler login`, then `npm run deploy`.
* **GitHub Actions:** add the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, then run the *Deploy* workflow.

## Screenshots

![Dark theme with the Persian right-to-left interface](docs/img/screenshot-dark-fa.png)

## Known limitations

* **Export runs in real time.** A 3-minute video takes about 3 minutes, and the window must stay visible.
* **Safari** ignores colour adjustments (it has no canvas filters); a notice is shown.
* **Green screen** is computed per pixel in JavaScript and can be slow on large frames.
* "Enhance voice" is EQ and compression, **not** AI noise removal.
* In the browser, "MP4" exports may contain VP9 video, which not every player accepts. The Windows app can convert to
  H.264/AAC for you. Exported WebM files often lack a duration header.
* Only the system's own decoders are used, so unusual codecs (e.g. ProRes) may not import.
* Not built yet: reverse playback, speed curves, transitions between clips, auto-captions and other AI tools,
  stabiliser, tracking, collage maker.

More detail, how it works, and the roadmap: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Project layout

```
src/ops.ts          Pure timeline maths (split, trim, snap, keyframes). Unit-tested.
src/engine.ts       Canvas renderer, playback, audio graph, export.
src/store.ts        App state and undo history.
src/components/     Interface.
electron/main.cjs   Desktop shell.
```

## Credits and license

MIT. The Windows app bundles [FFmpeg](https://ffmpeg.org) (GPL-3.0, via `ffmpeg-static`) and runs it as a separate
program only for the H.264 conversion; see [ATTRIBUTION.md](ATTRIBUTION.md). Inspired by OpenCut, FilmCraft, InShot and LangCore Live2D Studio; no code or artwork was copied.
See [ATTRIBUTION.md](ATTRIBUTION.md).
