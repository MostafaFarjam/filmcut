import { engine } from './engine';
import { clearAll } from './storage';
import { importFiles } from './media';
import { useStore } from './store';
import { clipEnd, defaultLook, findFreeStart, MIN_DUR, sortedOnTrack, splitClip, uid } from './ops';
import type { Clip } from './types';

/** Split the selected video at the playhead and insert a 2-second still of that frame. */
export async function freezeFrame() {
  const s = useStore.getState();
  const c = s.project.clips.find((x) => x.id === s.selectedId);
  if (!c || c.kind !== 'video' || s.playhead <= c.start + MIN_DUR || s.playhead >= clipEnd(c) - MIN_DUR) {
    s.toast(s.tr('clipTooShort'));
    return;
  }
  const at = s.playhead;
  const blob = await engine.captureFrame(c.id);
  if (!blob) return;
  const [m] = await importFiles([new File([blob], `${c.name} freeze.png`, { type: 'image/png' })]);
  const parts = splitClip(c, at);
  if (!m || !parts) return;
  const [a, b] = parts;
  const hold = 2;
  const still: Clip = {
    id: uid(), trackId: c.trackId, kind: 'image', mediaId: m.id, name: m.name, start: at, duration: hold, inPoint: 0,
    speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0, transform: c.transform, look: c.look ?? defaultLook(),
  };
  useStore.getState().commit((p) => ({
    ...p,
    clips: p.clips.flatMap((x) => {
      if (x.id === c.id) return [a, still, { ...b, start: b.start + hold }];
      if (x.trackId === c.trackId && x.start >= clipEnd(c) - 1e-9) return [{ ...x, start: x.start + hold }];
      return [x];
    }),
  }));
  useStore.getState().select(still.id);
}

let recorder: MediaRecorder | null = null;

/** Record from the microphone while the video plays; the take lands on the audio track at the playhead. */
export async function toggleVoiceover() {
  const s = useStore.getState();
  if (recorder) { recorder.stop(); return; }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch {
    s.toast(s.tr('micDenied'), 'error');
    return;
  }
  const startAt = s.playhead;
  const chunks: Blob[] = [];
  const rec = new MediaRecorder(stream);
  recorder = rec;
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    engine.pause();
    recorder = null;
    useStore.getState().setRecording(false);
    if (!chunks.length) return;
    const type = rec.mimeType || 'audio/webm';
    const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
    const [m] = await importFiles([new File(chunks, `Voice ${new Date().toLocaleTimeString()}.${ext}`, { type })]);
    if (m) useStore.getState().placeMedia(m.id, { start: startAt, trackId: useStore.getState().project.tracks.find((t) => t.kind === 'audio')?.id });
  };
  rec.start();
  useStore.getState().setRecording(true);
  s.toast(s.tr('voiceHint'));
  if (engine.duration > 0) engine.play();
}

export function addSticker(emoji: string) {
  useStore.getState().addText({ content: emoji, size: 22, shadow: false, weight: 400 }, { y: 0, duration: 3 });
}

/** Copy a video's sound onto the audio track and mute the original, so it can be edited on its own. */
export function extractAudio() {
  const s = useStore.getState();
  const c = s.project.clips.find((x) => x.id === s.selectedId);
  const track = s.project.tracks.find((t) => t.kind === 'audio' && !t.locked);
  if (!c || c.kind !== 'video' || !track) return;
  const start = findFreeStart(sortedOnTrack(s.project.clips, track.id), c.start, c.duration);
  const audio: Clip = {
    id: uid(), trackId: track.id, kind: 'audio', mediaId: c.mediaId, name: `${c.name} (audio)`, start, duration: c.duration,
    inPoint: c.inPoint, speed: c.speed, volume: c.volume, muted: false, fadeIn: 0, fadeOut: 0,
    transform: c.transform, look: defaultLook(),
  };
  s.commit((p) => ({ ...p, clips: [...p.clips.map((x) => (x.id === c.id ? { ...x, muted: true } : x)), audio] }));
  s.toast(s.tr('extractDone'));
}

/** Start an empty project (asks first if the current one has clips). */
export async function newProject() {
  const s = useStore.getState();
  if (s.project.clips.length > 0 && !window.confirm(s.tr('confirmClear'))) return;
  engine.pause();
  useStore.getState().resetProject();
  await clearAll().catch(() => undefined);
}
