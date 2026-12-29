import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { useStore } from '../store';
import { engine, supportedFormats } from '../engine';
import { formatDuration, projectDuration } from '../ops';
import { Kbd } from './ui';
import { desktop, isDesktop } from '../desktop';

function Modal({ children, onClose, label }: { children: React.ReactNode; onClose: () => void; label: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={label}>{children}</div>
    </div>
  );
}

const BPP = { standard: 0.09, high: 0.16, max: 0.28 } as const;
const RES: Array<{ id: string; short: number; key: 'resProject' | 'res720' | 'res1080' | 'res1440' | 'res2160' }> = [
  { id: 'project', short: 0, key: 'resProject' }, { id: '720', short: 720, key: 'res720' }, { id: '1080', short: 1080, key: 'res1080' },
  { id: '1440', short: 1440, key: 'res1440' }, { id: '2160', short: 2160, key: 'res2160' },
];
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

function canShare(r: { blob: Blob; file: string }) {
  try { return !!navigator.canShare?.({ files: [new File([r.blob], r.file, { type: r.blob.type })] }); } catch { return false; }
}

export function ExportDialog() {
  const open = useStore((s) => s.exportOpen);
  const project = useStore((s) => s.project);
  const tr = useStore((s) => s.tr);
  const formats = useMemo(() => (open ? supportedFormats() : []), [open]);
  const [name, setName] = useState('');
  const [fmt, setFmt] = useState('');
  const [quality, setQuality] = useState<keyof typeof BPP>('high');
  const [res, setRes] = useState('project');
  const [fps, setFps] = useState(0);
  const [state, setState] = useState<'idle' | 'running' | 'converting' | 'done' | 'saved' | 'error'>('idle');
  const [convert, setConvert] = useState(true);
  const [savedPath, setSavedPath] = useState('');
  const [note, setNote] = useState('');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ url: string; file: string; blob: Blob } | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      setName(project.name || tr('untitled'));
      setFmt((f) => f || formats[0]?.id || '');
      setState('idle'); setProgress(0); setError(''); setSavedPath(''); setNote('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;
  const dur = projectDuration(project);
  const close = () => {
    abort.current?.abort();
    if (result) URL.revokeObjectURL(result.url);
    setResult(null);
    useStore.getState().setExportOpen(false);
  };

  const start = async () => {
    const f = formats.find((x) => x.id === fmt);
    if (!f || dur <= 0) return;
    const ctl = new AbortController();
    abort.current = ctl;
    setState('running'); setProgress(0);
    desktop?.setBusy(true);
    try {
      const target = RES.find((r) => r.id === res)?.short ?? 0;
      const k = target ? target / Math.min(project.width, project.height) : 1;
      const width = even(project.width * k);
      const height = even(project.height * k);
      const rate = fps || project.fps;
      const bits = Math.round(width * height * rate * BPP[quality]);
      const blob = await engine.exportVideo({ fps: rate, videoBitsPerSecond: bits, mimeType: f.mime, width, height }, (p) => { setProgress(p); desktop?.setProgress(p); }, ctl.signal);
      const file = `${name.trim() || 'video'}.${f.ext}`;
      setResult({ url: URL.createObjectURL(blob), file, blob });
      setState('done');
      if (desktop && convert) {
        // The browser engine records VP9/Opus; convert to H.264/AAC so it plays everywhere.
        setState('converting');
        const res: { ok: boolean; canceled?: boolean; path?: string; error?: string } = await desktop.transcode(await blob.arrayBuffer(), name.trim() || 'video').catch((e) => ({ ok: false, error: String(e) }));
        if (res.ok && res.path) { setSavedPath(res.path); setState('saved'); return; }
        if (!res.ok) setNote(tr('convertFailed', { msg: (res.error ?? '').slice(0, 200) }));
        setState('done');
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') { setState('idle'); return; }
      setError((e as Error).message); setState('error');
    } finally {
      desktop?.setBusy(false);
      desktop?.setProgress(-1);
    }
  };

  return (
    <Modal onClose={close} label={tr('exportVideo')}>
      <h2>{tr('exportVideo')}</h2>
      {formats.length === 0 ? <p className="note">{tr('exportUnsupported')}</p> : state === 'converting' ? (
        <>
          <p className="note">{tr('converting')}</p>
          <div className="progress" role="progressbar"><i style={{ width: '100%' }} /></div>
        </>
      ) : state === 'saved' ? (
        <>
          <p>{tr('savedTo', { path: savedPath })}</p>
          <div className="row"><button className="btn primary" onClick={close}>{tr('close')}</button></div>
        </>
      ) : state === 'idle' || state === 'error' ? (
        <>
          <div className="field"><div className="field-row"><label>{tr('exportName')}</label></div>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><div className="field-row"><label>{tr('exportFormat')}</label></div>
            <select className="input" value={fmt} onChange={(e) => setFmt(e.target.value)}>
              {formats.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select></div>
          <div className="field"><div className="field-row"><label>{tr('exportQuality')}</label></div>
            <div className="seg">
              {(['standard', 'high', 'max'] as const).map((q) => (
                <button key={q} aria-pressed={quality === q} onClick={() => setQuality(q)}>
                  {tr(q === 'standard' ? 'qualityStandard' : q === 'high' ? 'qualityHigh' : 'qualityMax')}
                </button>
              ))}
            </div></div>
          <div className="field"><div className="field-row"><label>{tr('exportResolution')}</label></div>
            <select className="input" value={res} onChange={(e) => setRes(e.target.value)}>
              {RES.map((r) => <option key={r.id} value={r.id}>{tr(r.key)}</option>)}
            </select></div>
          <div className="field"><div className="field-row"><label>{tr('exportFps')}</label></div>
            <div className="seg">
              {[0, 24, 30, 60].map((v) => <button key={v} aria-pressed={fps === v} onClick={() => setFps(v)}>{v === 0 ? project.fps : v}</button>)}
            </div></div>
          <p className="note">{formatDuration(dur)}</p>
          {isDesktop && <label className="check"><input type="checkbox" checked={convert} onChange={(e) => setConvert(e.target.checked)} />{tr('exportConvert')}</label>}
          <p className="note">{tr(isDesktop ? 'exportInfoDesktop' : 'exportInfo', { d: formatDuration(dur) })}</p>
          {state === 'error' && <p className="note" style={{ color: 'var(--danger)' }}>{tr('exportFailed', { msg: error })}</p>}
          <div className="row"><button className="btn" onClick={close}>{tr('cancel')}</button>
            <button className="btn primary" onClick={() => void start()}>{tr('startExport')}</button></div>
        </>
      ) : state === 'running' ? (
        <>
          <p className="note">{tr('exporting')} {Math.round(progress * 100)}%</p>
          <div className="progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progress * 100}%` }} /></div>
          <div className="row"><button className="btn" onClick={() => abort.current?.abort()}>{tr('cancel')}</button></div>
        </>
      ) : (
        <>
          <p>{tr('exportDone')}</p>
          {note && <p className="note">{note}</p>}
          <div className="row"><button className="btn" onClick={close}>{tr('close')}</button>
            {canShare(result!) && <button className="btn" onClick={() => void navigator.share({ files: [new File([result!.blob], result!.file, { type: result!.blob.type })] }).catch(() => undefined)}><Share2 />{tr('share')}</button>}
            <a className="btn primary" href={result!.url} download={result!.file} style={{ textDecoration: 'none' }}><Download />{tr('download')}</a></div>
        </>
      )}
    </Modal>
  );
}

export function HelpDialog() {
  const open = useStore((s) => s.helpOpen);
  const tr = useStore((s) => s.tr);
  if (!open) return null;
  const rows: Array<[string, string]> = [
    [tr('scPlay'), 'Space'], [tr('scSplit'), 'S'], [tr('scDelete'), 'Del'], [tr('scRipple'), 'Shift Del'],
    [tr('scUndo'), 'Ctrl Z'], [tr('scRedo'), 'Ctrl Shift Z'], [tr('scDup'), 'Ctrl D'],
    [tr('scFrame'), '← →'], [tr('scSecond'), 'Shift ← →'], [tr('scTrimIn'), '['], [tr('scTrimOut'), ']'],
    [tr('scZoom'), '+ -'], [tr('scHome'), 'Home End'],
  ];
  const close = () => useStore.getState().setHelpOpen(false);
  return (
    <Modal onClose={close} label={tr('shortcutsTitle')}>
      <div className="field-row"><h2>{tr('shortcutsTitle')}</h2><button className="btn ghost icon" aria-label={tr('close')} onClick={close}><X /></button></div>
      <div className="sc-grid">{rows.map(([l, k]) => (<><span key={l}>{l}</span><span className="keys"><Kbd keys={k} /></span></>))}</div>
    </Modal>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
    </div>
  );
}
