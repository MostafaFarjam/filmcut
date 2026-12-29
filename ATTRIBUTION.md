# Attribution and licensing notes

FilmCut is an original codebase. **No source code, assets or artwork were copied** from the projects
below. They were studied for product and interface ideas only.

| Project | License | What we took (ideas only) |
|---|---|---|
| [OpenCut](https://github.com/OpenCut-app/OpenCut) | MIT | A calm, uncluttered editor layout: media on the left, preview in the middle, one properties panel, one timeline. |
| [FilmCraft](https://github.com/storytold/filmcraft) | MIT OR Apache-2.0 | The feature checklist of a real NLE: split/trim/ripple, snapping, per-clip fades, speed, color looks, captions with SRT, keyboard shortcuts, autosave, undo history. |
| [LangCore Live2D Studio](https://github.com/Misakago/langcore-live2d-studio) | AGPL-3.0-only (code), separate art license | Visual mood only: soft cobalt palette, faint grid stage, glassy surfaces, keycap tooltips. Its code is AGPL and its character art is all-rights-reserved, so nothing from it is used. |

| [InShot](https://inshot.com) (Android/iOS app) | Proprietary, closed source | Interaction ideas only, taken from its public store descriptions and reviews: a horizontal tool strip that changes with the selection, one tool open at a time, Canvas shapes with blurred background, flip/rotate, freeze frame, stickers, voice-over. The app was **not** decompiled or copied, and none of its code, filters, stickers, fonts or music are used. |

## Bundled in the Windows app

* **Electron** (MIT) as the desktop shell.
* **FFmpeg** (GPL-3.0 build, from the [`ffmpeg-static`](https://github.com/eugeneware/ffmpeg-static) package) is shipped as a separate
  executable and run as its own process only to convert an exported recording to H.264/AAC. FFmpeg is free software;
  its source and license are available at <https://ffmpeg.org> and in the `ffmpeg-static` package. FilmCut's own code stays MIT.

## Third-party packages used

React, Zustand, Vite, Vitest, TypeScript (MIT/Apache-2.0), lucide-react (ISC),
Inter and Vazirmatn fonts via Fontsource (SIL OFL 1.1).
