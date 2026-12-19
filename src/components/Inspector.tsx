import { useStore, selectedClipOf } from '../store';
import type { Clip, Look, TextStyle, Transform } from '../types';
import { defaultLook } from '../ops';
import { ColorField, Section, Segmented, Slider } from './ui';
import type { Key } from '../i18n';

const LOOKS: Array<{ key: Key; look: Partial<Look>; css: string }> = [
  { key: 'original', look: {}, css: 'none' },
  { key: 'warm', look: { temperature: 0.6, saturation: 1.1, contrast: 1.05 }, css: 'sepia(.35) saturate(1.2)' },
  { key: 'cool', look: { temperature: -0.6, saturation: 0.95, contrast: 1.05 }, css: 'hue-rotate(-20deg) saturate(.9)' },
  { key: 'vivid', look: { saturation: 1.5, contrast: 1.15 }, css: 'saturate(1.6) contrast(1.1)' },
  { key: 'mono', look: { saturation: 0, contrast: 1.1 }, css: 'grayscale(1)' },
  { key: 'faded', look: { saturation: 0.75, contrast: 0.88, brightness: 1.08, sepia: 0.2, vignette: 0.25 }, css: 'saturate(.7) contrast(.85) sepia(.25)' },
  { key: 'noir', look: { saturation: 0, contrast: 1.4, brightness: 0.9, vignette: 0.55 }, css: 'grayscale(1) contrast(1.4) brightness(.8)' },
  { key: 'dream', look: { brightness: 1.1, contrast: 0.92, saturation: 1.2, blur: 1.2, temperature: 0.2 }, css: 'brightness(1.1) saturate(1.2) blur(1px)' },
];

const pct = (v: number) => `${Math.round(v * 100)}%`;
const sec = (v: number) => `${v.toFixed(1)}s`;

function ProjectSettings() {
  const p = useStore((s) => s.project);
  const tr = useStore((s) => s.tr);
  const set = (fn: Parameters<ReturnType<typeof useStore.getState>['commit']>[0]) => useStore.getState().commit(fn);
  const shape = p.width > p.height ? (p.width / p.height > 1.5 ? 'landscape' : 'classic') : p.width < p.height ? 'portrait' : 'square';
  const dims: Record<string, [number, number]> = { landscape: [1920, 1080], portrait: [1080, 1920], square: [1080, 1080], classic: [1440, 1080] };
  return (
    <>
      <div className="empty"><strong>{tr('noSelection')}</strong><span>{tr('noSelectionHint')}</span></div>
      <Section title={tr('project')}>
        <div className="field">
          <div className="field-row"><label>{tr('format')}</label></div>
          <select className="input" value={shape} onChange={(e) => { const [w, h] = dims[e.target.value]; set((x) => ({ ...x, width: w, height: h })); }}>
            <option value="landscape">{tr('landscape')}</option>
            <option value="portrait">{tr('portrait')}</option>
            <option value="square">{tr('square')}</option>
            <option value="classic">{tr('classic')}</option>
          </select>
        </div>
        <div className="field">
          <div className="field-row"><label>{tr('frameRate')}</label></div>
          <Segmented value={p.fps} options={[24, 25, 30, 60].map((v) => ({ value: v, label: String(v) }))} onChange={(v) => set((x) => ({ ...x, fps: v }))} />
        </div>
        <ColorField label={tr('background')} value={p.background} onChange={(v) => useStore.getState().patch((x) => ({ ...x, background: v }))} />
      </Section>
    </>
  );
}

function PositionSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const set = (t: Partial<Transform>) => useStore.getState().updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, ...t } }), false);
  const tf = clip.transform;
  return (
    <Section title={tr('position')}>
      <Slider label={tr('posX')} value={tf.x} min={-100} max={100} step={0.5} resetTo={0} format={(v) => `${v.toFixed(1)}%`} onChange={(v) => set({ x: v })} />
      <Slider label={tr('posY')} value={tf.y} min={-100} max={100} step={0.5} resetTo={0} format={(v) => `${v.toFixed(1)}%`} onChange={(v) => set({ y: v })} />
      <Slider label={tr('scale')} value={tf.scale} min={0.1} max={4} step={0.01} resetTo={1} format={pct} onChange={(v) => set({ scale: v })} />
      <Slider label={tr('rotation')} value={tf.rotation} min={-180} max={180} step={1} resetTo={0} format={(v) => `${v}°`} onChange={(v) => set({ rotation: v })} />
      <Slider label={tr('opacity')} value={tf.opacity} min={0} max={1} step={0.01} resetTo={1} format={pct} onChange={(v) => set({ opacity: v })} />
      {clip.kind !== 'text' && (
        <div className="field">
          <div className="field-row"><label>{tr('fit')}</label></div>
          <Segmented value={tf.fit} options={[{ value: 'contain', label: tr('fitContain') }, { value: 'cover', label: tr('fitCover') }]}
            onChange={(v) => useStore.getState().updateClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, fit: v } }))} />
        </div>
      )}
    </Section>
  );
}

function FadeSliders({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const max = Math.max(0.1, Math.min(5, clip.duration / 2));
  const up = (p: Partial<Clip>) => useStore.getState().updateClip(clip.id, (c) => ({ ...c, ...p }), false);
  return (
    <>
      <Slider label={tr('fadeIn')} value={Math.min(clip.fadeIn, max)} min={0} max={max} step={0.1} resetTo={0} format={sec} onChange={(v) => up({ fadeIn: v })} />
      <Slider label={tr('fadeOut')} value={Math.min(clip.fadeOut, max)} min={0} max={max} step={0.1} resetTo={0} format={sec} onChange={(v) => up({ fadeOut: v })} />
    </>
  );
}

function SoundSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const up = (p: Partial<Clip>) => useStore.getState().updateClip(clip.id, (c) => ({ ...c, ...p }), false);
  return (
    <Section title={tr('sound')}>
      <Slider label={tr('volume')} value={clip.volume} min={0} max={1.5} step={0.01} resetTo={1} format={pct} onChange={(v) => up({ volume: v })} />
      <label className="check"><input type="checkbox" checked={clip.muted} onChange={(e) => useStore.getState().updateClip(clip.id, (c) => ({ ...c, muted: e.target.checked }))} />{tr('muteClip')}</label>
      <Slider label={tr('speed')} value={clip.speed} min={0.25} max={4} step={0.05} resetTo={1} format={(v) => `${v.toFixed(2)}×`}
        onChange={(v) => useStore.getState().setSpeed(clip.id, v)} />
      {clip.kind === 'audio' && <FadeSliders clip={clip} />}
    </Section>
  );
}

function ColorSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const look = clip.look;
  const set = (l: Partial<Look>) => useStore.getState().updateClip(clip.id, (c) => ({ ...c, look: { ...c.look, ...l } }), false);
  const apply = (l: Partial<Look>) => useStore.getState().updateClip(clip.id, (c) => ({ ...c, look: { ...defaultLook(), ...l } }));
  const same = (l: Partial<Look>) => JSON.stringify({ ...defaultLook(), ...l }) === JSON.stringify(look);
  return (
    <Section title={tr('color')} defaultOpen={false}>
      <div className="looks">
        {LOOKS.map((l) => (
          <button key={l.key} className="look" aria-pressed={same(l.look)} onClick={() => apply(l.look)}>
            <i style={{ filter: l.css }} />{tr(l.key)}
          </button>
        ))}
      </div>
      <Slider label={tr('brightness')} value={look.brightness} min={0.2} max={2} resetTo={1} format={pct} onChange={(v) => set({ brightness: v })} />
      <Slider label={tr('contrast')} value={look.contrast} min={0.2} max={2} resetTo={1} format={pct} onChange={(v) => set({ contrast: v })} />
      <Slider label={tr('saturation')} value={look.saturation} min={0} max={2.5} resetTo={1} format={pct} onChange={(v) => set({ saturation: v })} />
      <Slider label={tr('temperature')} value={look.temperature} min={-1} max={1} resetTo={0} format={(v) => v.toFixed(2)} onChange={(v) => set({ temperature: v })} />
      <Slider label={tr('hue')} value={look.hue} min={-180} max={180} step={1} resetTo={0} format={(v) => `${v}°`} onChange={(v) => set({ hue: v })} />
      <Slider label={tr('sepia')} value={look.sepia} min={0} max={1} resetTo={0} format={pct} onChange={(v) => set({ sepia: v })} />
      <Slider label={tr('blur')} value={look.blur} min={0} max={20} step={0.5} resetTo={0} format={(v) => `${v}px`} onChange={(v) => set({ blur: v })} />
      <Slider label={tr('vignette')} value={look.vignette} min={0} max={1} resetTo={0} format={pct} onChange={(v) => set({ vignette: v })} />
      <button className="btn sm" onClick={() => apply({})}>{tr('resetSection')}</button>
    </Section>
  );
}

function TextSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const st = clip.text!;
  const set = (p: Partial<TextStyle>, history = false) => useStore.getState().updateClip(clip.id, (c) => ({
    ...c, text: { ...c.text!, ...p },
    name: p.content !== undefined ? (p.content.split('\n')[0].slice(0, 24) || 'Text') : c.name,
  }), history);
  return (
    <Section title={tr('text')}>
      <div className="field">
        <div className="field-row"><label>{tr('textContent')}</label></div>
        <textarea className="input" dir="auto" value={st.content}
          onFocus={() => useStore.getState().checkpoint()}
          onChange={(e) => set({ content: e.target.value })} />
      </div>
      <Slider label={tr('textSize')} value={st.size} min={2} max={30} step={0.5} format={(v) => `${v}`} onChange={(v) => set({ size: v })} />
      <div className="field">
        <div className="field-row"><label>{tr('textWeight')}</label></div>
        <Segmented value={st.weight} options={[{ value: 400, label: 'Aa' }, { value: 600, label: 'Aa+' }, { value: 800, label: 'Aa++' }]}
          onChange={(v) => set({ weight: v as TextStyle['weight'] }, true)} />
      </div>
      <div className="field">
        <Segmented value={st.align} options={[{ value: 'left', label: tr('alignLeft') }, { value: 'center', label: tr('alignCenter') }, { value: 'right', label: tr('alignRight') }]}
          onChange={(v) => set({ align: v }, true)} />
      </div>
      <ColorField label={tr('textColor')} value={st.color} onChange={(v) => set({ color: v })} />
      <label className="check"><input type="checkbox" checked={!!st.box} onChange={(e) => set({ box: e.target.checked ? '#000000' : '' }, true)} />{tr('textBox')}</label>
      {st.box && (
        <>
          <ColorField label={tr('textBox')} value={st.box} onChange={(v) => set({ box: v })} />
          <Slider label={tr('opacity')} value={st.boxOpacity} min={0} max={1} format={pct} onChange={(v) => set({ boxOpacity: v })} />
        </>
      )}
      <label className="check"><input type="checkbox" checked={!!st.outline} onChange={(e) => set({ outline: e.target.checked ? '#000000' : '' }, true)} />{tr('textOutline')}</label>
      {st.outline && <ColorField label={tr('textOutline')} value={st.outline} onChange={(v) => set({ outline: v })} />}
      <label className="check"><input type="checkbox" checked={st.shadow} onChange={(e) => set({ shadow: e.target.checked }, true)} />{tr('textShadow')}</label>
    </Section>
  );
}

export function Inspector() {
  const clip = useStore(selectedClipOf);
  const tr = useStore((s) => s.tr);
  return (
    <aside className="panel right">
      <div className="panel-title">{tr('inspector')}</div>
      <div className="panel-body" style={{ padding: 0 }}>
        {!clip ? <ProjectSettings /> : (
          <>
            {clip.kind === 'text' && <TextSection clip={clip} />}
            {clip.kind !== 'audio' && <PositionSection clip={clip} />}
            {clip.kind !== 'audio' && (
              <Section title={`${tr('fadeIn')} / ${tr('fadeOut')}`} defaultOpen={clip.kind === 'text'}>
                <FadeSliders clip={clip} />
              </Section>
            )}
            {(clip.kind === 'video' || clip.kind === 'audio') && <SoundSection clip={clip} />}
            {(clip.kind === 'video' || clip.kind === 'image') && <ColorSection clip={clip} />}
          </>
        )}
      </div>
    </aside>
  );
}
