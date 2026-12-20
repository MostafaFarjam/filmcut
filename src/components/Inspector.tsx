import { FlipHorizontal2, FlipVertical2, RotateCw } from 'lucide-react';
import { useRef } from 'react';
import { useStore, selectedClipOf, type Tool } from '../store';
import type { Clip, Look, TextStyle, Transform } from '../types';
import { defaultLook, evalKf, hasKfAt, KF_PROPS, removeKf, setKf, transformAt } from '../ops';
import { importFont } from '../fonts';
import type { Blend, Chroma, Crop, Fx, KfProp, MaskShape } from '../types';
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
  const playhead = useStore((s) => s.playhead);
  const fps = useStore((s) => s.project.fps);
  const rel = Math.max(0, playhead - clip.start);
  const eps = 0.5 / fps;
  const tf = transformAt(clip, playhead);
  const animated = KF_PROPS.some((p) => clip.keyframes?.[p]?.length);

  const setProp = (prop: KfProp, v: number) => upClip(clip.id, (c) => {
    const list = c.keyframes?.[prop];
    if (list?.length) return { ...c, keyframes: { ...c.keyframes, [prop]: setKf(list, rel, v, eps) } };
    return { ...c, transform: { ...c.transform, [prop]: v } };
  });
  const toggleKf = (prop: KfProp, current: number) => upClip(clip.id, (c) => {
    const list = c.keyframes?.[prop];
    if (hasKfAt(list, rel, eps)) {
      const left = removeKf(list, rel, eps);
      const kf = { ...c.keyframes };
      if (left.length) kf[prop] = left; else delete kf[prop];
      return { ...c, transform: left.length ? c.transform : { ...c.transform, [prop]: current }, keyframes: Object.keys(kf).length ? kf : undefined };
    }
    return { ...c, keyframes: { ...c.keyframes, [prop]: setKf(list, rel, current, eps) } };
  }, true);
  const kfBtn = (prop: KfProp) => {
    const on = hasKfAt(clip.keyframes?.[prop], rel, eps);
    return (
      <button className={`kf${on ? ' on' : ''}`} aria-pressed={on} aria-label={on ? tr('removeKeyframe') : tr('addKeyframe')}
        title={on ? tr('removeKeyframe') : tr('addKeyframe')} onClick={() => toggleKf(prop, tf[prop])} />
    );
  };
  const hist = (t: Partial<Transform>) => upClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, ...t } }), true);
  const pip = (x: number, y: number, scale: number) => upClip(clip.id, (c) => ({
    ...c, keyframes: undefined, transform: { ...c.transform, x, y, scale, rotation: 0 },
  }), true);
  const visual = clip.kind !== 'text';

  return (
    <Section title={tr('position')}>
      {visual && (
        <div className="field">
          <div className="field-row"><label>{tr('pip')}</label></div>
          <div className="btn-row">
            <button className="btn sm" onClick={() => pip(-30, -30, 0.35)}>{tr('pipTL')}</button>
            <button className="btn sm" onClick={() => pip(30, -30, 0.35)}>{tr('pipTR')}</button>
            <button className="btn sm" onClick={() => pip(-30, 30, 0.35)}>{tr('pipBL')}</button>
            <button className="btn sm" onClick={() => pip(30, 30, 0.35)}>{tr('pipBR')}</button>
            <button className="btn sm" onClick={() => pip(0, 0, 1)}>{tr('pipFull')}</button>
          </div>
        </div>
      )}
      <div className="btn-row">
        <button className="btn sm" onClick={() => hist({ flipX: !clip.transform.flipX })} aria-pressed={!!clip.transform.flipX}><FlipHorizontal2 />{tr('flipH')}</button>
        <button className="btn sm" onClick={() => hist({ flipY: !clip.transform.flipY })} aria-pressed={!!clip.transform.flipY}><FlipVertical2 />{tr('flipV')}</button>
        <button className="btn sm" onClick={() => hist({ rotation: ((clip.transform.rotation + 270) % 360) - 180 })}><RotateCw />{tr('rotate90')}</button>
      </div>
      {animated && <p className="note">{tr('animatedHint')}</p>}
      <Slider label={tr('posX')} extra={kfBtn('x')} value={tf.x} min={-100} max={100} step={0.5} resetTo={0} format={(v) => `${v.toFixed(1)}%`} onChange={(v) => setProp('x', v)} />
      <Slider label={tr('posY')} extra={kfBtn('y')} value={tf.y} min={-100} max={100} step={0.5} resetTo={0} format={(v) => `${v.toFixed(1)}%`} onChange={(v) => setProp('y', v)} />
      <Slider label={tr('scale')} extra={kfBtn('scale')} value={tf.scale} min={0.1} max={4} step={0.01} resetTo={1} format={pct} onChange={(v) => setProp('scale', v)} />
      <Slider label={tr('rotation')} extra={kfBtn('rotation')} value={tf.rotation} min={-180} max={180} step={1} resetTo={0} format={(v) => `${Math.round(v)}°`} onChange={(v) => setProp('rotation', v)} />
      <Slider label={tr('opacity')} extra={kfBtn('opacity')} value={tf.opacity} min={0} max={1} step={0.01} resetTo={1} format={pct} onChange={(v) => setProp('opacity', v)} />
      {animated && <button className="btn sm" onClick={() => upClip(clip.id, (c) => ({ ...c, transform: { ...c.transform, ...Object.fromEntries(KF_PROPS.filter((p) => c.keyframes?.[p]?.length).map((p) => [p, evalKf(c.keyframes![p], rel, c.transform[p])])) }, keyframes: undefined }), true)}>{tr('clearKeyframes')}</button>}
      {visual && (
        <div className="field">
          <div className="field-row"><label>{tr('fit')}</label></div>
          <Segmented value={clip.transform.fit} options={[{ value: 'contain', label: tr('fitContain') }, { value: 'cover', label: tr('fitCover') }]} onChange={(v) => hist({ fit: v })} />
        </div>
      )}
    </Section>
  );
}

function CropSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const crop: Crop = clip.crop ?? { l: 0, r: 0, t: 0, b: 0 };
  const set = (p: Partial<Crop>) => upClip(clip.id, (c) => ({ ...c, crop: { ...(c.crop ?? { l: 0, r: 0, t: 0, b: 0 }), ...p } }));
  const f = (v: number) => `${Math.round(v)}%`;
  return (
    <Section title={tr('toolCrop')}>
      <Slider label={tr('cropLeft')} value={crop.l} min={0} max={80} step={1} resetTo={0} format={f} onChange={(v) => set({ l: v })} />
      <Slider label={tr('cropRight')} value={crop.r} min={0} max={80} step={1} resetTo={0} format={f} onChange={(v) => set({ r: v })} />
      <Slider label={tr('cropTop')} value={crop.t} min={0} max={80} step={1} resetTo={0} format={f} onChange={(v) => set({ t: v })} />
      <Slider label={tr('cropBottom')} value={crop.b} min={0} max={80} step={1} resetTo={0} format={f} onChange={(v) => set({ b: v })} />
      <button className="btn sm" onClick={() => upClip(clip.id, (c) => ({ ...c, crop: undefined }), true)}>{tr('resetSection')}</button>
    </Section>
  );
}

function MaskSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const opts: Array<{ value: MaskShape; label: string }> = [
    { value: 'none', label: tr('maskNone') }, { value: 'circle', label: tr('maskCircle') }, { value: 'rounded', label: tr('maskRounded') },
    { value: 'heart', label: tr('maskHeart') }, { value: 'star', label: tr('maskStar') },
  ];
  return (
    <Section title={tr('mask')}>
      <div className="seg wrap">
        {opts.map((o) => <button key={o.value} aria-pressed={(clip.mask ?? 'none') === o.value} onClick={() => upClip(clip.id, (c) => ({ ...c, mask: o.value }), true)}>{o.label}</button>)}
      </div>
    </Section>
  );
}

const BLENDS: Array<{ v: Blend; k: Key }> = [
  { v: 'source-over', k: 'blendNormal' }, { v: 'multiply', k: 'blendMultiply' }, { v: 'screen', k: 'blendScreen' }, { v: 'overlay', k: 'blendOverlay' },
  { v: 'soft-light', k: 'blendSoftLight' }, { v: 'lighten', k: 'blendLighten' }, { v: 'darken', k: 'blendDarken' }, { v: 'difference', k: 'blendDifference' },
  { v: 'color-dodge', k: 'blendDodge' },
];

function EffectsSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const fx: Fx = clip.fx ?? { kind: 'none', amount: 0.6 };
  const kinds: Array<{ value: Fx['kind']; label: string }> = [
    { value: 'none', label: tr('fxNone') }, { value: 'glitch', label: tr('fxGlitch') }, { value: 'noise', label: tr('fxNoise') }, { value: 'retro', label: tr('fxRetro') },
  ];
  return (
    <Section title={tr('effects')}>
      <div className="seg wrap">
        {kinds.map((o) => <button key={o.value} aria-pressed={fx.kind === o.value} onClick={() => upClip(clip.id, (c) => ({ ...c, fx: { ...fx, kind: o.value } }), true)}>{o.label}</button>)}
      </div>
      {fx.kind !== 'none' && <Slider label={tr('fxAmount')} value={fx.amount} min={0.05} max={1} format={pct} onChange={(v) => upClip(clip.id, (c) => ({ ...c, fx: { ...fx, amount: v } }))} />}
      <div className="field">
        <div className="field-row"><label>{tr('blend')}</label></div>
        <select className="input" value={clip.blend ?? 'source-over'} onChange={(e) => upClip(clip.id, (c) => ({ ...c, blend: e.target.value as Blend }), true)}>
          {BLENDS.map((b) => <option key={b.v} value={b.v}>{tr(b.k)}</option>)}
        </select>
      </div>
    </Section>
  );
}

function ChromaSection({ clip }: { clip: Clip }) {
  const tr = useStore((s) => s.tr);
  const ch: Chroma = clip.chroma ?? { on: false, color: '#00ff00', tolerance: 0.35, softness: 0.25 };
  const set = (p: Partial<Chroma>, history = false) => upClip(clip.id, (c) => ({ ...c, chroma: { ...ch, ...p } }), history);
  return (
    <Section title={tr('toolChroma')}>
      <label className="check"><input type="checkbox" checked={ch.on} onChange={(e) => set({ on: e.target.checked }, true)} />{tr('chromaOn')}</label>
      {ch.on && (
        <>
          <ColorField label={tr('chromaColor')} value={ch.color} onChange={(v) => set({ color: v })} />
          <Slider label={tr('chromaTolerance')} value={ch.tolerance} min={0.05} max={0.9} format={pct} onChange={(v) => set({ tolerance: v })} />
          <Slider label={tr('chromaSoftness')} value={ch.softness} min={0.02} max={0.8} format={pct} onChange={(v) => set({ softness: v })} />
        </>
      )}
      <p className="note">{tr('chromaHint')}</p>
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
      <label className="check"><input type="checkbox" checked={!!clip.enhance} onChange={(e) => upClip(clip.id, (c) => ({ ...c, enhance: e.target.checked }), true)} />{tr('enhanceVoice')}</label>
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
  const fonts = useStore((s) => s.fonts);
  const fontFile = useRef<HTMLInputElement>(null);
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
      <div className="field">
        <div className="field-row"><label>{tr('textFont')}</label></div>
        <select className="input" value={st.font ?? 'sans'} onChange={(e) => {
          if (e.target.value === '__import') { fontFile.current?.click(); return; }
          set({ font: e.target.value }, true);
        }}>
          <option value="sans">{tr('fontSans')}</option><option value="serif">{tr('fontSerif')}</option><option value="mono">{tr('fontMono')}</option>
          <option value="display">{tr('fontDisplay')}</option><option value="hand">{tr('fontHand')}</option>
          {fonts.map((f) => <option key={f} value={`custom:${f}`}>{f}</option>)}
          <option value="__import">{tr('fontImport')}</option>
        </select>
        <input ref={fontFile} type="file" hidden accept=".ttf,.otf,.woff,.woff2" onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (f) { const name = await importFont(f); if (name) set({ font: `custom:${name}` }, true); }
        }} />
      </div>
      <div className="field">
        <div className="field-row"><label>{tr('textAnim')}</label></div>
        <div className="seg wrap">
          {([['none', 'animNone'], ['slide', 'animSlide'], ['pop', 'animPop'], ['type', 'animType']] as const).map(([v, k]) => (
            <button key={v} aria-pressed={(st.anim ?? 'none') === v} onClick={() => set({ anim: v }, true)}>{tr(k)}</button>
          ))}
        </div>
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
      {(all || tool === 'crop') && visual && <CropSection clip={clip} />}
      {(all || tool === 'mask') && visual && <MaskSection clip={clip} />}
      {(all || tool === 'effects') && visual && <EffectsSection clip={clip} />}
      {(all || tool === 'chroma') && clip.kind === 'video' && <ChromaSection clip={clip} />}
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
