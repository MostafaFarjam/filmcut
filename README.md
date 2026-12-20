# FilmCut

A simple video editor that runs entirely in your browser. Your files never leave your device.

**Simple like OpenCut. Capable like FilmCraft.** Everything you need is on one screen; the advanced controls appear
only when you select a clip.

Persian (RTL) and English interface, switchable at any time.

## What you can do

* Import video, photos and music (drag and drop or choose files)
* Cut: split, trim by dragging, delete, ripple delete, duplicate, snapping, undo/redo
* Layers: overlay track, text track, audio track; mute / hide / lock each
* Per-clip: move/scale/rotate/opacity (drag directly on the preview), fade in/out, volume, speed
* Color: 8 one-click looks plus brightness, contrast, saturation, temperature, hue, sepia, blur, vignette
* Titles and captions in any language (Persian shaping and RTL supported); import/export `.srt`
* **InShot-style tool strip** along the bottom: it changes with what you select, and each tool opens alone
  (Split, Speed, Volume, Filter, Adjust, Fade, Position, Flip, Rotate, Freeze frame, Copy, Delete)
* Canvas shapes (16:9, 9:16, 1:1, 4:5, 3:4, 4:3, 3:2, 21:9) with an optional blurred background
* Emoji stickers, voice-over recording, and your own music
* **Keyframe animation** for position, size, rotation and opacity (click the diamond), shown as markers on the clip
* Picture-in-picture presets, **crop**, **masks** (circle, rounded, heart, star), **blend modes**
* **Green screen** (chroma key), effects: glitch, film grain, retro VHS
* Text fonts (including your own font files), entrance animations (slide, pop, typewriter)
* Detach audio from a video, and an "enhance voice" clean-up
* Export at 720p / 1080p / 2K / 4K and 24/30/60 fps, with Share on supported devices
* Waveforms and thumbnails on the timeline
* Autosave: close the tab and come back to your project, media included
* Export MP4 or WebM at 24/25/30/60 fps

Press <kbd>?</kbd> in the app for keyboard shortcuts.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run build      # outputs ./dist
```

Use a current Chrome, Edge, Firefox or Safari. Chrome/Edge give the full feature set (see limitations below).

## Put it online with Cloudflare

It is a static site, so no server is needed.

**Option A: dashboard (easiest).** Cloudflare dashboard → *Workers & Pages* → *Create* → connect this GitHub repository.
Build command `npm run build`, output directory `dist`.

**Option B: command line.**

```bash
npx wrangler login
npm run deploy
```

**Option C: GitHub Actions.** Add the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, then run the
*Deploy* workflow from the Actions tab.

## Limitations

Export currently records in real time (a 3-minute video takes about 3 minutes). Safari ignores colour adjustments. See
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full honest list, how it works, and the roadmap.

## Credits and license

MIT. Inspired by OpenCut, FilmCraft and LangCore Live2D Studio; no code or art was copied. See
[ATTRIBUTION.md](ATTRIBUTION.md).
