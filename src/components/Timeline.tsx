import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Lock, Unlock, Volume2, VolumeX } from 'lucide-react';
import { useStore } from '../store';
import { engine } from '../engine';
import {
  clamp, clipEnd, findFreeStart, formatDuration, hasSourceMedia, mediaLimitEnd, projectDuration, snapMove, snapPoints,
  snapTime, sortedOnTrack, trackAccepts, trimClipEnd, trimClipStart,
} from '../ops';
import type { Clip, MediaItem, Track } from '../types';
import { importAndPlace } from '../media';
import { MEDIA_MIME } from './LeftPanel';
import { Tip } from './ui';

const LANE_H: Record<Track['kind'], number> = { text: 34, video: 54, audio: 46 };
const RULER_H = 28;

function Wave({ peaks, from, to, color }: { peaks: number[]; from: number; to: number; color: string }) {
  const d = useMemo(() => {
    const a = Math.floor(clamp(from, 0, 1) * peaks.length);
    const b = Math.max(a + 1, Math.ceil(clamp(to, 0, 1) * peaks.length));
    const slice = peaks.slice(a, b);
    const n = slice.length;
    return slice.map((p, i) => {
      const x = (i / n) * 100;
      const h = Math.max(2, p * 90);
      return `M${x.toFixed(2)} ${50 - h / 2}v${h}`;
    }).join('');
  }, [peaks, from, to]);
  return (
    <svg className="wave" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
      <path d={d} stroke={color} vectorEffect="non-scaling-stroke" fill="none" style={{ strokeWidth: 1.5 }} />
    </svg>
  );
}

function ClipView({ clip, media, selected, zoom, locked, onDown }: {
  clip: Clip; media?: MediaItem; selected: boolean; zoom: number; locked: boolean;
  onDown: (e: React.PointerEvent, mode: 'move' | 'l' | 'r') => void;
}) {
  const w = clip.duration * zoom;
  const mdur = media?.duration || 1;
  const showWave = !!media?.peaks && (clip.kind === 'audio' || (clip.kind === 'video' && w > 60));
  return (
    <div className={`clip ${clip.kind}${selected ? ' sel' : ''}`} style={{ left: clip.start * zoom, width: w }}
      onPointerDown={(e) => onDown(e, 'move')} role="button" aria-label={clip.name} aria-pressed={selected}>
      {media?.thumb && clip.kind !== 'audio' && <div className="thumbs" style={{ backgroundImage: `url(${media.thumb})` }} />}
      {showWave && media?.peaks && (
        <Wave peaks={media.peaks} from={clip.inPoint / mdur} to={(clip.inPoint + clip.duration * clip.speed) / mdur} color={clip.kind === 'audio' ? '#bff0d6' : 'rgba(255,255,255,.8)'} />
      )}
      {clip.keyframes && [...new Set(Object.values(clip.keyframes).flatMap((l) => (l ?? []).map((k) => Math.round(k.t * 100) / 100)))].map((kt) => (
        <i key={kt} className="kfmark" style={{ left: kt * zoom }} />
      ))}
      {clip.fadeIn > 0 && <div className="fade-mark" style={{ width: clip.fadeIn * zoom, left: 0 }} />}
      {clip.fadeOut > 0 && <div className="fade-mark out" style={{ width: clip.fadeOut * zoom, right: 0 }} />}
      <div className="label">{clip.name}{clip.speed !== 1 ? ` · ${clip.speed.toFixed(2)}×` : ''}</div>
      {!locked && <><div className="handle l" onPointerDown={(e) => onDown(e, 'l')} /><div className="handle r" onPointerDown={(e) => onDown(e, 'r')} /></>}
    </div>
  );
}

function Ruler({ zoom, width, onScrub }: { zoom: number; width: number; onScrub: (e: React.PointerEvent) => void }) {
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
  const step = steps.find((s) => s * zoom >= 80) ?? 600;
  const minor = step / 5;
  const ticks: React.ReactNode[] = [];
  const total = width / zoom;
  const showMinor = minor * zoom >= 12 && total / minor < 3000;
  for (let t = 0; t <= total; t += showMinor ? minor : step) {
    const major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
    ticks.push(
      <div key={t.toFixed(3)} className={`tick${major ? '' : ' minor'}`} style={{ left: t * zoom }}>
        {major ? (step < 1 ? `${t.toFixed(1)}s` : formatDuration(t)) : ''}
      </div>,
    );
  }
  return <div className="ruler" onPointerDown={onScrub}>{ticks}</div>;
}

function Playhead({ scroller }: { scroller: React.RefObject<HTMLDivElement | null> }) {
  const t = useStore((s) => s.playhead);
  const zoom = useStore((s) => s.zoom);
  const playing = useStore((s) => s.playing);
  useEffect(() => {
    const el = scroller.current;
    if (!el || !playing) return;
    const x = t * zoom;
    if (x > el.scrollLeft + el.clientWidth - 40 || x < el.scrollLeft) el.scrollLeft = Math.max(0, x - 60);
  }, [t, zoom, playing, scroller]);
  return <div className="playhead" style={{ left: t * zoom }} />;
}

export function Timeline() {
  const project = useStore((s) => s.project);
  const media = useStore((s) => s.media);
  const zoom = useStore((s) => s.zoom);
  const selectedId = useStore((s) => s.selectedId);
  const tr = useStore((s) => s.tr);
  const scroller = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const [dropTrack, setDropTrack] = useState<string | null>(null);

  const dur = projectDuration(project);
  const viewW = scroller.current?.clientWidth ?? 800;
  const width = Math.max(viewW, (dur + 12) * zoom, 30 * zoom);

  const timeAt = (clientX: number) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return Math.max(0, (clientX - r.left) / zoom);
  };

  const scrub = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const move = (ev: PointerEvent) => {
      const s = useStore.getState();
      const pts = s.snapping ? snapPoints(s.project, null, -1) : [];
      engine.seek(snapTime(timeAt(ev.clientX), pts, 6 / s.zoom));
    };
    move(e.nativeEvent);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  const onClipDown = (e: React.PointerEvent, clip: Clip, mode: 'move' | 'l' | 'r') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const st = useStore.getState();
    st.select(clip.id);
    const track = st.project.tracks.find((t) => t.id === clip.trackId);
    if (!track || track.locked) return;
    const sx = e.clientX; const sy = e.clientY;
    let started = false;
    const orig = clip;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx;
      if (!started && Math.abs(dx) < 3 && Math.abs(ev.clientY - sy) < 3) return;
      if (!started) { started = true; useStore.getState().checkpoint(); }
      const s = useStore.getState();
      const thr = 8 / s.zoom;
      const pts = s.snapping ? snapPoints(s.project, orig.id, s.playhead) : [];
      const dt = dx / s.zoom;
      const m = orig.mediaId ? s.media[orig.mediaId] : undefined;
      if (mode === 'move') {
        let start = orig.start + dt;
        if (s.snapping) start = snapMove(start, orig.duration, pts, thr);
        let trackId = orig.trackId;
        const lane = document.elementsFromPoint(ev.clientX, ev.clientY).find((el) => (el as HTMLElement).dataset?.trackId) as HTMLElement | undefined;
        const tgt = lane && s.project.tracks.find((t) => t.id === lane.dataset.trackId);
        if (tgt && !tgt.locked && trackAccepts(tgt, orig.kind)) trackId = tgt.id;
        start = findFreeStart(sortedOnTrack(s.project.clips, trackId, orig.id), start, orig.duration);
        s.updateClip(orig.id, (c) => ({ ...c, start, trackId }), false);
      } else {
        const others = sortedOnTrack(s.project.clips, orig.trackId, orig.id);
        if (mode === 'l') {
          const prevEnd = Math.max(0, ...others.filter((o) => clipEnd(o) <= orig.start + 1e-9).map(clipEnd));
          let ns = orig.start + dt;
          if (s.snapping) ns = snapTime(ns, pts, thr);
          s.updateClip(orig.id, () => trimClipStart(orig, ns, prevEnd), false);
        } else {
          const next = others.find((o) => o.start >= clipEnd(orig) - 1e-9);
          let max = next ? next.start : Infinity;
          if (hasSourceMedia(orig) && m) max = Math.min(max, mediaLimitEnd(orig, m.duration));
          let ne = clipEnd(orig) + dt;
          if (s.snapping) ne = snapTime(ne, pts, thr);
          s.updateClip(orig.id, () => trimClipEnd(orig, ne, max), false);
        }
      }
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  const onDrop = (e: React.DragEvent, track: Track) => {
    e.preventDefault();
    setDropTrack(null);
    const t = timeAt(e.clientX);
    const id = e.dataTransfer.getData(MEDIA_MIME);
    if (id) useStore.getState().placeMedia(id, { trackId: track.id, start: t });
    else if (e.dataTransfer.files.length) void importAndPlace([...e.dataTransfer.files], t, track.id);
  };

  const onWheel = (e: React.WheelEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const el = scroller.current!;
    const rect = el.getBoundingClientRect();
    const off = e.clientX - rect.left;
    const tCur = (el.scrollLeft + off) / zoom;
    const nz = clamp(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 4, 600);
    useStore.getState().setZoom(nz);
    requestAnimationFrame(() => { el.scrollLeft = tCur * nz - off; });
  };

  return (
    <div className="timeline" dir="ltr">
      <div className="tl-heads">
        <div className="tl-head-ruler" />
        {project.tracks.map((t) => (
          <div key={t.id} className="tl-head" style={{ height: LANE_H[t.kind] + 1 }}>
            <span>{t.name}</span>
            <span className="tools">
              {t.kind !== 'audio' && (
                <Tip label={tr('trackHide')} up><button className={`btn ghost sm icon${t.hidden ? ' on' : ''}`} aria-label={tr('trackHide')} aria-pressed={t.hidden} onClick={() => useStore.getState().toggleTrack(t.id, 'hidden')}>{t.hidden ? <EyeOff /> : <Eye />}</button></Tip>
              )}
              {t.kind !== 'text' && (
                <Tip label={tr('trackMute')} up><button className={`btn ghost sm icon${t.muted ? ' on' : ''}`} aria-label={tr('trackMute')} aria-pressed={t.muted} onClick={() => useStore.getState().toggleTrack(t.id, 'muted')}>{t.muted ? <VolumeX /> : <Volume2 />}</button></Tip>
              )}
              <Tip label={tr('trackLock')} up><button className={`btn ghost sm icon${t.locked ? ' on' : ''}`} aria-label={tr('trackLock')} aria-pressed={t.locked} onClick={() => useStore.getState().toggleTrack(t.id, 'locked')}>{t.locked ? <Lock /> : <Unlock />}</button></Tip>
            </span>
          </div>
        ))}
      </div>
      <div className="tl-scroll" ref={scroller} onWheel={onWheel}>
        <div className="tl-canvas" ref={canvasRef} style={{ width }}>
          <Ruler zoom={zoom} width={width} onScrub={scrub} />
          {project.tracks.map((t) => (
            <div key={t.id} data-track-id={t.id}
              className={`lane${t.locked ? ' locked' : ''}${t.hidden ? ' dim' : ''}${dropTrack === t.id ? ' drop' : ''}`}
              style={{ height: LANE_H[t.kind] + 1 }}
              onPointerDown={(e) => { if (e.target === e.currentTarget) { useStore.getState().select(null); scrub(e); } }}
              onDragOver={(e) => {
                const ok = e.dataTransfer.types.includes(MEDIA_MIME) || e.dataTransfer.types.includes('Files');
                if (ok && !t.locked) { e.preventDefault(); setDropTrack(t.id); }
              }}
              onDragLeave={() => setDropTrack((c) => (c === t.id ? null : c))}
              onDrop={(e) => onDrop(e, t)}>
              {project.clips.filter((c) => c.trackId === t.id).map((c) => (
                <ClipView key={c.id} clip={c} media={c.mediaId ? media[c.mediaId] : undefined} zoom={zoom}
                  selected={c.id === selectedId} locked={t.locked} onDown={(e, mode) => onClipDown(e, c, mode)} />
              ))}
            </div>
          ))}
          <Playhead scroller={scroller} />
          {project.clips.length === 0 && <div className="tl-empty">{tr('emptyTimeline')}</div>}
        </div>
      </div>
    </div>
  );
}
