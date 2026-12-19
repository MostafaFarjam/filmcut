import { FlipHorizontal2, FlipVertical2, RotateCw } from 'lucide-react';
import { useStore, selectedClipOf, type Tool } from '../store';
import type { Clip, Look, TextStyle, Transform } from '../types';
import { defaultLook } from '../ops';
import { addSticker } from '../actions';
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

const SHAPES: Array<{ id: string; key: Key; w: number; h: number }> = [
  { id: 'landscape', key: 'landscape', w: 1920, h: 1080 },
  { id: 'portrait', key: 'portrait', w: 1080, h: 1920 },
  { id: 'square', key: 'square', w: 1080, h: 1080 },
  { id: 'p45', key: 'shape45', w: 1080, h: 1350 },
  { id: 'p34', key: 'shape34', w: 1080, h: 1440 },
  { id: 'classic', key: 'classic', w: 1440, h: 1080 },
  { id: 'photo', key: 'shape32', w: 1620, h: 1080 },
  { id: 'cinema', key: 'shape219', w: 1920, h: 822 },
];

const EMOJI = '😀 😂 🥹 😍 😎 🤩 😭 😡 🥳 🤔 👍 👏 🙏 💪 ❤️ 🔥 ✨ ⭐ 🎉 🎬 🎵 🎧 📸 🌅 🌈 ☀️ 🌙 ⚡ 💯 ✅ ❌ ⚠️ 👀 🚀 🏆 💎 🎁 🍕 ☕ 🐱 🐶 🌸 🌍 🏠 🚗 ✈️ 📍'.split(' ');

const pct = (v: number) => `${Math.round(v * 100)}%`;
const sec = (v: number) => `${v.toFixed(1)}s`;
const upClip = (id: string, fn: (c: Clip) => Clip, history = false) => useStore.getState().updateClip(id, fn, history);

function CanvasSection() {
  const p = useStore((s) => s.project);
  const tr = useStore((s) => s.tr);
  const current = SHAPES.find((x) => x.w === p.width && x.h === p.height)?.id ?? '';
  const commit = useStore.getState().commit;
  return (
    <Section title={tr('canvas')}>
      <div className="field">
        <div className="field-row"><label>{tr('format')}</label></div>
        <div className="shapes">
          {SHAPES.map((x) => (
            <button key={x.id} className="shape" aria-pressed={current === x.id} onClick={() => commit((q) => ({ ...q, width: x.w, height: x.h }))}>
              <i style={{ aspectRatio: `${x.w} / ${x.h}`, [x.w >= x.h ? 'width' : 'height']: 26 }} />{tr(x.key)}
            </button>
          ))}
        </div>
      </div>
      <label className="check"><input type="checkbox" checked={!!p.bgBlur} onChange={(e) => commit((q) => ({ ...q, bgBlur: e.target.checked }))} />{tr('blurBackground')}</label>
      {!p.bgBlur && <ColorField label={tr('background')} value={p.background} onChange={(v) => useStore.getState().patch((x) => ({ ...x, background: v }))} />}
      <div className="field">
        <div className="field-row"><label>{tr('frameRate')}</label></div>
        <Segmented value={p.fps} options={[24, 25, 30, 60].map((v) => ({ value: v, label: String(v) }))} onChange={(v) => commit((x) => ({ ...x, fps: v }))} />
      </div>
    </Section>
  );
}

function StickerSection() {
  const tr = useStore((s) => s.tr);
  return (
    <Section title={tr('stickers')}>
      <div className="emoji-grid">
        {EMOJI.map((e) => <button key={e} className="emoji" aria-label={e} onClick={() => addSticker(e)}>{e}</button>)}
      </div>
    </Section>
  );
}

function PositionSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const set = (t: Partial<Transform>) => upClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, ...t } }));
  const tf = clip.transform;
  const hist = (t: Partial<Transform>) => upClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, ...t } }), true);
  return (
    <Section title={tr('position')}>
      <div className="btn-row">
        <button className="btn sm" onClick={() => hist({ flipX: !tf.flipX })} aria-pressed={!!tf.flipX}><FlipHorizontal2 />{tr('flipH')}</button>
        <button className="btn sm" onClick={() => hist({ flipY: !tf.flipY })} aria-pressed={!!tf.flipY}><FlipVertical2 />{tr('flipV')}</button>
        <button className="btn sm" onClick={() => hist({ rotation: ((tf.rotation + 90 + 180) % 360) - 180 })}><RotateCw />{tr('rotate90')}</button>
      </div>
      <Slider label={tr('posX')} value={tf.x} min={-100} max={100} step={0.5} resetTo={0} format={(v) => `${v.toFixed(1)}%`} onChange={(v) => set({ x: v })} />
      <Slider label={tr('posY')} value={tf.y} min={-100} max={100} step={0.5} resetTo={0} format={(v) => `${v.toFixed(1)}%`} onChange={(v) => set({ y: v })} />
      <Slider label={tr('scale')} value={tf.scale} min={0.1} max={4} step={0.01} resetTo={1} format={pct} onChange={(v) => set({ scale: v })} />
      <Slider label={tr('rotation')} value={tf.rotation} min={-180} max={180} step={1} resetTo={0} format={(v) => `${v}°`} onChange={(v) => set({ rotation: v })} />
      <Slider label={tr('opacity')} value={tf.opacity} min={0} max={1} step={0.01} resetTo={1} format={pct} onChange={(v) => set({ opacity: v })} />
      {clip.kind !== 'text' && (
        <div className="field">
          <div className="field-row"><label>{tr('fit')}</label></div>
          <Segmented value={tf.fit} options={[{ value: 'contain', label: tr('fitContain') }, { value: 'cover', label: tr('fitCover') }]} onChange={(v) => hist({ fit: v })} />
        </div>
      )}
    </Section>
  );
}

function FadeSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const max = Math.max(0.1, Math.min(5, clip.duration / 2));
  return (
    <Section title={`${tr('fadeIn')} / ${tr('fadeOut')}`}>
      <Slider label={tr('fadeIn')} value={Math.min(clip.fadeIn, max)} min={0} max={max} step={0.1} resetTo={0} format={sec} onChange={(v) => upClip(clip.id, (c) => ({ ...c, fadeIn: v }))} />
      <Slider label={tr('fadeOut')} value={Math.min(clip.fadeOut, max)} min={0} max={max} step={0.1} resetTo={0} format={sec} onChange={(v) => upClip(clip.id, (c) => ({ ...c, fadeOut: v }))} />
    </Section>
  );
}

function SpeedSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  return (
    <Section title={tr('speed')}>
      <Slider label={tr('speed')} value={clip.speed} min={0.1} max={4} step={0.05} resetTo={1} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => useStore.getState().setSpeed(clip.id, v)} />
    </Section>
  );
}

function VolumeSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  return (
    <Section title={tr('sound')}>
      <Slider label={tr('volume')} value={clip.volume} min={0} max={1.5} step={0.01} resetTo={1} format={pct} onChange={(v) => upClip(clip.id, (c) => ({ ...c, volume: v }))} />
      <label className="check"><input type="checkbox" checked={clip.muted} onChange={(e) => upClip(clip.id, (c) => ({ ...c, muted: e.target.checked }), true)} />{tr('muteClip')}</label>
    </Section>
  );
}

function FilterBody({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const apply = (l: Partial<Look>) => upClip(clip.id, (c) => ({ ...c, look: { ...defaultLook(), ...l } }), true);
  const same = (l: Partial<Look>) => JSON.stringify({ ...defaultLook(), ...l }) === JSON.stringify(clip.look);
  return (
    <div className="looks">
      {LOOKS.map((l) => (
        <button key={l.key} className="look" aria-pressed={same(l.look)} onClick={() => apply(l.look)}>
          <i style={{ filter: l.css }} />{tr(l.key)}
        </button>
      ))}
    </div>
  );
}

function AdjustBody({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const look = clip.look;
  const set = (l: Partial<Look>) => upClip(clip.id, (c) => ({ ...c, look: { ...c.look, ...l } }));
  return (
    <>
      <Slider label={tr('brightness')} value={look.brightness} min={0.2} max={2} resetTo={1} format={pct} onChange={(v) => set({ brightness: v })} />
      <Slider label={tr('contrast')} value={look.contrast} min={0.2} max={2} resetTo={1} format={pct} onChange={(v) => set({ contrast: v })} />
      <Slider label={tr('saturation')} value={look.saturation} min={0} max={2.5} resetTo={1} format={pct} onChange={(v) => set({ saturation: v })} />
      <Slider label={tr('temperature')} value={look.temperature} min={-1} max={1} resetTo={0} format={(v) => v.toFixed(2)} onChange={(v) => set({ temperature: v })} />
      <Slider label={tr('hue')} value={look.hue} min={-180} max={180} step={1} resetTo={0} format={(v) => `${v}°`} onChange={(v) => set({ hue: v })} />
      <Slider label={tr('sepia')} value={look.sepia} min={0} max={1} resetTo={0} format={pct} onChange={(v) => set({ sepia: v })} />
      <Slider label={tr('blur')} value={look.blur} min={0} max={20} step={0.5} resetTo={0} format={(v) => `${v}px`} onChange={(v) => set({ blur: v })} />
      <Slider label={tr('vignette')} value={look.vignette} min={0} max={1} resetTo={0} format={pct} onChange={(v) => set({ vignette: v })} />
      <button className="btn sm" onClick={() => upClip(clip.id, (c) => ({ ...c, look: defaultLook() }), true)}>{tr('resetSection')}</button>
    </>
  );
}

function TextSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const st = clip.text!;
  const set = (p: Partial<TextStyle>, history = false) => upClip(clip.id, (c) => ({
    ...c, text: { ...c.text!, ...p },
    name: p.content !== undefined ? (p.content.split('\n')[0].slice(0, 24) || 'Text') : c.name,
  }), history);
  return (
    <Section title={tr('text')}>
      <div className="field">
        <div className="field-row"><label>{tr('textContent')}</label></div>
        <textarea className="input" dir="auto" value={st.content} onFocus={() => useStore.getState().checkpoint()} onChange={(e) => set({ content: e.target.value })} />
      </div>
      <Slider label={tr('textSize')} value={st.size} min={2} max={40} step={0.5} format={(v) => `${v}`} onChange={(v) => set({ size: v })} />
      <div className="field">
        <div className="field-row"><label>{tr('textWeight')}</label></div>
        <Segmented value={st.weight} options={[{ value: 400, label: 'Aa' }, { value: 600, label: 'Aa+' }, { value: 800, label: 'Aa++' }]} onChange={(v) => set({ weight: v as TextStyle['weight'] }, true)} />
      </div>
      <Segmented value={st.align} options={[{ value: 'left', label: tr('alignLeft') }, { value: 'center', label: tr('alignCenter') }, { value: 'right', label: tr('alignRight') }]} onChange={(v) => set({ align: v }, true)} />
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

/** One tool at a time (InShot-style); with no tool chosen, a selected clip shows everything it supports. */
function ClipPanels({ clip, tool }: { clip: Clip; tool: Tool | null }) {
  const tr = useStore((s) => s.tr);
  const visual = clip.kind === 'video' || clip.kind === 'image';
  const media = clip.kind === 'video' || clip.kind === 'audio';
  const all = tool === null;
  return (
    <>
      {(all || tool === 'text') && clip.kind === 'text' && <TextSection clip={clip} />}
      {(all || tool === 'position') && clip.kind !== 'audio' && <PositionSection clip={clip} />}
      {(all || tool === 'fade') && <FadeSection clip={clip} />}
      {(all || tool === 'volume') && media && <VolumeSection clip={clip} />}
      {(all || tool === 'speed') && media && <SpeedSection clip={clip} />}
      {(all || tool === 'filter') && visual && <Section title={tr('looks')} defaultOpen><FilterBody clip={clip} /></Section>}
      {(all || tool === 'adjust') && visual && <Section title={tr('color')} defaultOpen={tool === 'adjust'}><AdjustBody clip={clip} /></Section>}
    </>
  );
}

export function Inspector() {
  const clip = useStore(selectedClipOf);
  const tool = useStore((s) => s.activeTool);
  const tr = useStore((s) => s.tr);
  return (
    <aside className="panel right">
      <div className="panel-title">{tr('inspector')}</div>
      <div className="panel-body" style={{ padding: 0 }}>
        {tool === 'canvas' && <CanvasSection />}
        {tool === 'stickers' && <StickerSection />}
        {tool !== 'canvas' && tool !== 'stickers' && (clip ? <ClipPanels clip={clip} tool={tool} /> : (
          <>
            <div className="empty"><strong>{tr('noSelection')}</strong><span>{tr('noSelectionHint')}</span></div>
            <CanvasSection />
          </>
        ))}
      </div>
    </aside>
  );
}
