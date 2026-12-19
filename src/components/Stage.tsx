import { useEffect, useRef, useState } from 'react';
import { engine, canvasFilterSupported } from '../engine';
import { useStore, selectedClipOf } from '../store';
import { clipEnd } from '../ops';

export function Stage() {
  const host = useRef<HTMLDivElement>(null);
  const project = useStore((s) => s.project);
  const playhead = useStore((s) => s.playhead);
  const tr = useStore((s) => s.tr);
  const clip = useStore(selectedClipOf);
  const [, force] = useState(0);
  const inner = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth - 36, h: el.clientHeight - 36 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const h = host.current;
    if (!h) return;
    h.appendChild(engine.canvas);
    engine.schedule();
    return () => { if (engine.canvas.parentElement === h) h.removeChild(engine.canvas); };
  }, []);

  // Re-read overlay bounds after the engine has drawn this state.
  useEffect(() => { const id = requestAnimationFrame(() => force((n) => n + 1)); return () => cancelAnimationFrame(id); }, [project, playhead]);

  const aspect = project.width / project.height;
  const fitW = Math.max(0, Math.min(box.w, box.h * aspect));
  const fitH = fitW / aspect;
  const b = clip && playhead >= clip.start && playhead < clipEnd(clip) ? engine.bounds.get(clip.id) : undefined;
  const W = project.width;
  const H = project.height;

  const startDrag = (e: React.PointerEvent) => {
    const s = useStore.getState();
    const c = selectedClipOf(s);
    if (!c || c.kind === 'audio' || !engine.bounds.has(c.id)) { engine.toggle(); return; }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const sx = e.clientX; const sy = e.clientY;
    const ox = c.transform.x; const oy = c.transform.y;
    let moved = false;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - sx; const dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 4) return;
      if (!moved) { moved = true; useStore.getState().checkpoint(); }
      useStore.getState().updateClip(c.id, (x) => ({
        ...x, transform: { ...x.transform, x: Math.round((ox + (dx / rect.width) * 100) * 10) / 10, y: Math.round((oy + (dy / rect.height) * 100) * 10) / 10 },
      }), false);
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
      if (!moved) engine.toggle();
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  };

  return (
    <section className="stage" aria-label={tr('preview')}>
      <div className="stage-inner" ref={inner}>
        <div className="frame" dir="ltr" style={{ width: fitW, height: fitH }}
          onPointerDown={startDrag}>
          <div ref={host} style={{ width: '100%', height: '100%' }} />
          {b && (
            <div className="selbox" style={{
              left: `${((b.cx - b.w / 2) / W) * 100}%`, top: `${((b.cy - b.h / 2) / H) * 100}%`,
              width: `${(b.w / W) * 100}%`, height: `${(b.h / H) * 100}%`,
              transform: `rotate(${b.rot}deg)`,
            }} />
          )}
        </div>
        {project.clips.length === 0 && <div className="stage-empty"><span>{tr('emptyTimeline')}</span></div>}
      </div>
      {clip && clip.kind !== 'audio' && <div className="stage-hint">{tr('moveHint')}</div>}
      {!canvasFilterSupported && <div className="stage-hint" style={{ bottom: 28, color: 'var(--amber)' }}>{tr('safariFilter')}</div>}
    </section>
  );
}
