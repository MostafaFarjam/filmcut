# How FilmCut works

## What the three reference projects taught us

**OpenCut** (new Rust-core rewrite): at the time of study the web app is a shell (TanStack Start + shadcn/ui)
and its `/editor` route is a "Coming soon" page. Its value is the *philosophy*: one screen, few panels, nothing
you have to learn first. The older "classic" editor is the polished one.

**FilmCraft**: a professional NLE written in Rust (own H.264/HEVC/ProRes codecs, wgpu compositor, ~90 effects,
mixer, colour wheels and curves, keyframe graphs, dockable workspaces). Powerful, and exactly why it is hard to
approach: every feature is visible at once.

**InShot** (closed-source mobile app, studied from public descriptions only): its secret is layout, not features.
A bottom tool strip whose buttons change with the selection, one tool open at a time, big icons with one-word
labels. FilmCut copies that interaction model (`ToolStrip.tsx`, tool-aware `Inspector.tsx`); every tool operates on
the same data model as the desktop panels, so nothing is duplicated.

**LangCore Live2D Studio**: a polished React/WebGL studio. We borrowed only its mood.

## The design idea: capability without clutter

| Layer | What the user sees | FilmCraft equivalent |
|---|---|---|
| Always visible | Media, preview, timeline, Play/Split/Delete, Export | Editing workspace |
| Appears when a clip is selected | Position, fades, sound, speed | Effect Controls, Audio gain |
| Folded away until opened | Color looks + 8 sliders, text styling | Color workspace, Titles |
| Keyboard only | Trim to playhead, ripple delete, frame step | Trim tools, J/K/L |

Rules we kept: sentence-case plain words ("Fade in", not "Opacity ramp"); one primary button per screen;
defaults that work (first clip sets the frame shape; clips snap; fades are optional).

## Desktop shell (`electron/`)
* `main.cjs` serves the built site from `app://filmcut` (a secure origin) and owns the window, the native menu, single-instance
  handling, window-state memory, taskbar progress and the keep-awake lock.
* **File access is allow-listed.** Files from "Open with" or the Import dialog are added to an approved set and can then be read
  through `localfile://`; any other path returns 403. This was checked in an automated run (approved path 200, `/etc/hostname` 403).
* `preload.cjs` exposes a tiny `window.filmcutDesktop` object (events and status messages only; no Node, no file system).
* **Export conversion.** The renderer records VP9/Opus with `MediaRecorder`. The main process writes it to a temp folder, runs the
  bundled FFmpeg (`libx264`, `aac`, standard TV colour range) and asks where to save. If conversion fails, the original recording
  is still offered.
* The renderer waits until the saved project is restored before telling the shell it is ready, so a file opened at launch is not
  wiped by the restore (this race was found and fixed during the automated run).
* Not yet tested on real Windows: the installer, file associations, taskbar progress, and sleep prevention.

## Visual design
Neubrutalism in strict black and white: 2.5 px outlines, hard offset shadows with no blur, flat fills, uppercase
labels, buttons that "press in" on click. All colour comes from CSS variables in `src/styles.css`;
`[data-theme='dark']` swaps them so the same layout renders white-on-black. Timeline clips are told apart by fill
pattern instead of colour (solid = video, grey = photo, dots = audio, stripes = text). Fonts: Space Grotesk for Latin,
Vazirmatn for Persian. The only colour left in the interface is the filter-preview swatch, because it shows what a
colour filter does.

## Code map

| File | Job |
|---|---|
| `src/types.ts` | Project / Clip / Track data model (plain JSON, so it saves and diffs easily). |
| `src/ops.ts` | **Pure** timeline maths: split, trim, snap, free-slot search, ripple delete, fades, filters. Unit-tested. |
| `src/srt.ts` | SRT/VTT parse and write. Unit-tested, including right-to-left text. |
| `src/store.ts` | Zustand store: project, selection, playhead, undo/redo (gesture-aware: one history entry per drag). |
| `src/engine.ts` | The renderer. Draws each frame on a 2D canvas, keeps hidden `<video>`/`<audio>` elements in sync, routes sound through Web Audio, and records the result with `MediaRecorder` for export. |
| `src/media.ts` | Import: metadata, thumbnail, waveform peaks. |
| `src/storage.ts` | IndexedDB autosave of the project *and* the media blobs. |
| `src/components/*` | UI. The timeline uses plain pointer events; no drag-and-drop library. |
| `electron/main.cjs` | Desktop shell. Serves `dist/` over a secure `app://` origin; only the microphone permission is granted. |

### Rendering
Each frame: fill background → for each track from bottom to top → for each clip under the playhead draw it with
its transform. A clip with a colour look is first drawn to a scratch canvas using `ctx.filter`, then tinted
(temperature, vignette) with `source-atop`, then composited. Text is drawn with the canvas text API, which handles
Persian/Arabic shaping and right-to-left direction.

### Time
Seconds as floats, snapped to the project frame rate only when the user steps by frames. FilmCraft uses exact
integer ticks; that is a future improvement if frame-exact interchange is ever needed.

## Known limitations (honest list)

* **Export is real-time.** It plays the project once and records it, so a 3-minute video takes 3 minutes and the tab
  must stay visible. A faster offline exporter would use WebCodecs (+ a muxer such as mediabunny). Planned.
* Colour adjustments rely on `CanvasRenderingContext2D.filter`, which Safari has not shipped; Safari shows a notice
  and ignores the colour sliders.
* Exported WebM files from `MediaRecorder` often lack a duration header (players still play them; some editors
  complain). Prefer MP4 where the browser offers it.
* Large 4K sources may not play smoothly in the preview on weak machines; there is no proxy-media system yet.
* No keyframes, transitions between adjacent clips (use overlapping clips on two tracks with fades), or audio
  effects yet.
* Only the browser's own decoders are used, so unusual codecs (ProRes, HEVC on some platforms) may fail to import.
* Tested: pure logic with unit tests, type-check and production build. The interactive UI has **not** been exercised
  in an automated browser test yet.

## Added from the InShot feature list (second pass)
Keyframes (`ops.evalKf`, eased, unit-tested), crop, masks, blend modes, chroma key, glitch/grain/VHS effects, text fonts
and entrance animation, detach audio, voice clean-up (Web Audio: high-pass + presence EQ + compressor), export size/fps.

Honest notes: chroma key works per pixel in JavaScript, so it is slow on large frames. "Enhance voice" is EQ and
compression, **not** AI noise removal. Glitch/VHS are procedural approximations, not InShot's effect packs.

## Still not done from the InShot list
Auto-captions, text-to-speech, voice changer, AI background removal / object removal / upscaling / expand,
AI cut (silence removal), smart tracking, stabiliser, reverse playback, speed curves, clone effect, beat-synced effects,
collage maker, and real transitions between clips. The AI items need an on-device model (e.g. Whisper via WebGPU)
or a paid server, which is a product decision; the rest are buildable.

## Older note: not done yet from the InShot list
Reverse playback, chroma key (green screen), speed ramping/curves, transitions between clips, motion-tracked
stickers, animated text, audio effects, and a picture-in-picture preset. Reverse and chroma key are feasible
(frame cache / per-pixel shader) but were left out to keep this release small.

## Roadmap
1. WebCodecs offline export (faster than real time).
2. Keyframes for position / scale / opacity.
3. Real transitions between adjacent clips.
4. Detach audio from video, audio ducking, noise reduction.
5. Auto-captions (on-device Whisper via WebGPU).
6. Proxy media + thumbnails strip per clip.
