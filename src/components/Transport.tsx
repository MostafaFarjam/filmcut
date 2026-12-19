import { Magnet, Pause, Play, Scissors, SkipBack, SkipForward, Trash2, ZoomIn, ZoomOut, Copy, Maximize2 } from 'lucide-react';
import { useStore, totalDuration } from '../store';
import { engine } from '../engine';
import { formatTimecode, projectDuration } from '../ops';
import { Tip } from './ui';

function Time() {
  const t = useStore((s) => s.playhead);
  const fps = useStore((s) => s.project.fps);
  const dur = useStore((s) => projectDuration(s.project));
  return <div className="tc" aria-live="off">{formatTimecode(t, fps)} <small>/ {formatTimecode(dur, fps)}</small></div>;
}

export function Transport() {
  const playing = useStore((s) => s.playing);
  const snapping = useStore((s) => s.snapping);
  const zoom = useStore((s) => s.zoom);
  const hasSel = useStore((s) => s.selectedId !== null);
  const tr = useStore((s) => s.tr);
  const fit = () => {
    const w = document.querySelector('.tl-scroll')?.clientWidth ?? 800;
    useStore.getState().setZoom((w - 40) / Math.max(5, totalDuration()));
  };
  return (
    <div className="transport">
      <Tip label={tr('toStart')} kbd="Home" up><button className="btn ghost icon" aria-label={tr('toStart')} onClick={() => engine.seek(0)}><SkipBack /></button></Tip>
      <Tip label={playing ? tr('pause') : tr('play')} kbd="Space" up>
        <button className="btn primary icon" aria-label={playing ? tr('pause') : tr('play')} onClick={() => engine.toggle()}>{playing ? <Pause /> : <Play />}</button>
      </Tip>
      <Tip label={tr('toEnd')} kbd="End" up><button className="btn ghost icon" aria-label={tr('toEnd')} onClick={() => engine.seek(totalDuration())}><SkipForward /></button></Tip>
      <Time />
      <span className="sep" />
      <Tip label={tr('split')} kbd="S" up><button className="btn icon" aria-label={tr('split')} onClick={() => useStore.getState().splitAtPlayhead()}><Scissors /></button></Tip>
      <Tip label={tr('duplicate')} kbd="Ctrl D" up><button className="btn icon" aria-label={tr('duplicate')} disabled={!hasSel} onClick={() => useStore.getState().duplicateSelected()}><Copy /></button></Tip>
      <Tip label={tr('delete')} kbd="Del" up><button className="btn icon danger" aria-label={tr('delete')} disabled={!hasSel} onClick={() => useStore.getState().deleteSelected()}><Trash2 /></button></Tip>
      <span style={{ flex: 1 }} />
      <Tip label={tr('snapping')} up><button className={`btn icon${snapping ? ' on' : ''}`} aria-pressed={snapping} aria-label={tr('snapping')} onClick={() => useStore.getState().setSnapping(!snapping)}><Magnet /></button></Tip>
      <div className="zoom">
        <Tip label={tr('zoomOut')} kbd="-" up><button className="btn ghost sm icon" aria-label={tr('zoomOut')} onClick={() => useStore.getState().setZoom(zoom / 1.4)}><ZoomOut /></button></Tip>
        <input type="range" min={Math.log(4)} max={Math.log(600)} step={0.01} value={Math.log(zoom)} aria-label={tr('zoomIn')}
          onChange={(e) => useStore.getState().setZoom(Math.exp(Number(e.target.value)))} />
        <Tip label={tr('zoomIn')} kbd="+" up><button className="btn ghost sm icon" aria-label={tr('zoomIn')} onClick={() => useStore.getState().setZoom(zoom * 1.4)}><ZoomIn /></button></Tip>
      </div>
      <Tip label={tr('fitTimeline')} up><button className="btn ghost sm icon" aria-label={tr('fitTimeline')} onClick={fit}><Maximize2 /></button></Tip>
    </div>
  );
}
