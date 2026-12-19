import { useRef, useState } from 'react';
import { Captions, Film, Image as ImageIcon, Music, Plus, Trash2, Upload, Type } from 'lucide-react';
import { useStore } from '../store';
import { importFiles, importAndPlace } from '../media';
import { deleteMedia } from '../storage';
import { formatDuration, uid, defaultLook, defaultText, defaultTransform } from '../ops';
import { parseSrt, toSrt } from '../srt';
import type { TextStyle } from '../types';
import { Tip } from './ui';

export const MEDIA_MIME = 'application/x-filmcut-media';

function MediaTab() {
  const media = useStore((s) => s.media);
  const tr = useStore((s) => s.tr);
  const fileRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const items = Object.values(media);
  const kindLabel = { video: tr('kindVideo'), audio: tr('kindAudio'), image: tr('kindImage') } as const;

  const remove = async (id: string) => {
    const used = useStore.getState().project.clips.filter((c) => c.mediaId === id).length;
    if (used > 0 && !window.confirm(tr('confirmRemoveMedia', { n: used }))) return;
    useStore.getState().removeMedia(id);
    deleteMedia(id).catch(() => undefined);
  };

  return (
    <div className="panel-body"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); void importFiles([...e.dataTransfer.files]); }}>
      <div className={`dropzone${over ? ' over' : ''}`}>
        <Upload aria-hidden />
        <strong>{tr('importHint')}</strong>
        <span>{tr('importSub')}</span>
        <button className="btn primary" onClick={() => fileRef.current?.click()}>{tr('chooseFiles')}</button>
        <input ref={fileRef} type="file" multiple hidden accept="video/*,audio/*,image/*,.mkv,.mov"
          onChange={(e) => { void importFiles([...(e.target.files ?? [])]); e.target.value = ''; }} />
      </div>
      <div className="media-grid">
        {items.map((m) => (
          <div key={m.id} className="media-card" draggable
            onDragStart={(e) => { e.dataTransfer.setData(MEDIA_MIME, m.id); e.dataTransfer.effectAllowed = 'copy'; }}
            onDoubleClick={() => useStore.getState().placeMedia(m.id)}>
            <div className="media-thumb" style={m.thumb ? { backgroundImage: `url(${m.thumb})` } : undefined}>
              {!m.thumb && (m.kind === 'audio' ? <Music /> : m.kind === 'image' ? <ImageIcon /> : <Film />)}
            </div>
            <span className="badge">{kindLabel[m.kind]}</span>
            <div className="media-actions">
              <Tip label={tr('addToTimeline')}><button className="btn sm icon" aria-label={tr('addToTimeline')} onClick={() => useStore.getState().placeMedia(m.id)}><Plus /></button></Tip>
              <Tip label={tr('removeFromProject')}><button className="btn sm icon danger" aria-label={tr('removeFromProject')} onClick={() => void remove(m.id)}><Trash2 /></button></Tip>
            </div>
            <div className="media-meta"><b title={m.name}>{m.name}</b><span>{m.kind === 'image' ? '' : formatDuration(m.duration)}</span></div>
          </div>
        ))}
      </div>
    </div>
  );
}

const STYLES: Array<{ key: 'styleClean' | 'styleBoxed' | 'styleBold' | 'styleOutline'; style: Partial<TextStyle>; preview: React.CSSProperties }> = [
  { key: 'styleClean', style: { weight: 600, size: 6, shadow: true }, preview: { fontWeight: 600, textShadow: '0 2px 6px #000' } },
  { key: 'styleBoxed', style: { weight: 600, size: 5.5, box: '#000000', boxOpacity: 0.65, shadow: false }, preview: { fontWeight: 600, background: 'rgba(0,0,0,.65)', padding: '2px 8px', borderRadius: 6 } },
  { key: 'styleBold', style: { weight: 800, size: 11, shadow: true }, preview: { fontWeight: 800, fontSize: 20, textShadow: '0 2px 6px #000' } },
  { key: 'styleOutline', style: { weight: 800, size: 9, outline: '#000000', shadow: false }, preview: { fontWeight: 800, WebkitTextStroke: '2px #000', paintOrder: 'stroke fill' } },
];

function TextTab() {
  const tr = useStore((s) => s.tr);
  const srtRef = useRef<HTMLInputElement>(null);

  const importSrt = async (file: File) => {
    const cues = parseSrt(await file.text());
    const s = useStore.getState();
    if (!cues.length) { s.toast(s.tr('srtNone'), 'error'); return; }
    const track = s.project.tracks.find((t) => t.kind === 'text');
    if (!track) return;
    const clips = cues.map((c) => ({
      id: uid(), trackId: track.id, kind: 'text' as const, name: c.text.split('\n')[0].slice(0, 24),
      start: c.start, duration: c.end - c.start, inPoint: 0, speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0,
      transform: { ...defaultTransform(), y: 38 }, look: defaultLook(),
      text: { ...defaultText(), content: c.text, size: 5.5, weight: 600 as const, box: '#000000', boxOpacity: 0.65, shadow: false },
    }));
    // Replace any overlapping text so imports never stack on top of each other.
    s.commit((p) => ({ ...p, clips: [...p.clips.filter((x) => x.trackId !== track.id), ...clips] }));
    s.toast(s.tr('srtDone', { n: clips.length }));
  };

  const exportSrt = () => {
    const s = useStore.getState();
    const cues = s.project.clips.filter((c) => c.kind === 'text' && c.text?.content.trim())
      .sort((a, b) => a.start - b.start)
      .map((c) => ({ start: c.start, end: c.start + c.duration, text: c.text!.content }));
    if (!cues.length) { s.toast(s.tr('srtEmpty')); return; }
    const url = URL.createObjectURL(new Blob([toSrt(cues)], { type: 'application/x-subrip' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${s.project.name || 'subtitles'}.srt`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  return (
    <div className="panel-body">
      <div className="stack">
        <button className="btn" onClick={() => useStore.getState().addText({ content: tr('newTitle'), size: 11, weight: 800 }, { y: 0 })}><Type />{tr('addTitle')}</button>
        <button className="btn" onClick={() => useStore.getState().addText({ content: tr('newCaption'), size: 5.5, weight: 600, box: '#000000', boxOpacity: 0.65, shadow: false }, { y: 38 })}><Captions />{tr('addCaption')}</button>
      </div>
      <div className="section-label">{tr('styles')}</div>
      <div className="chips">
        {STYLES.map((s) => (
          <button key={s.key} className="chip" onClick={() => useStore.getState().addText({ content: tr('newTitle'), ...s.style }, { y: s.style.size && s.style.size > 8 ? 0 : 38 })}>
            <span style={{ color: '#fff', ...s.preview }}>{tr(s.key)}</span>
          </button>
        ))}
      </div>
      <div className="section-label" />
      <div className="stack">
        <button className="btn" onClick={() => srtRef.current?.click()}><Upload />{tr('importSrt')}</button>
        <input ref={srtRef} type="file" accept=".srt,.vtt,text/plain" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importSrt(f); e.target.value = ''; }} />
        <button className="btn" onClick={exportSrt}><Captions />{tr('exportSrt')}</button>
      </div>
    </div>
  );
}

export function LeftPanel() {
  const tab = useStore((s) => s.leftTab);
  const tr = useStore((s) => s.tr);
  return (
    <aside className="panel left">
      <div className="panel-head" role="tablist">
        <button className="tab" role="tab" aria-selected={tab === 'media'} onClick={() => useStore.getState().setLeftTab('media')}>{tr('media')}</button>
        <button className="tab" role="tab" aria-selected={tab === 'text'} onClick={() => useStore.getState().setLeftTab('text')}>{tr('text')}</button>
      </div>
      {tab === 'media' ? <MediaTab /> : <TextTab />}
    </aside>
  );
}

export { importAndPlace };
