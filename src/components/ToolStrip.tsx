import { useRef } from 'react';
import {
  AudioLines, Blend, Copy, FlipHorizontal2, Gauge, ImagePlus, Mic, Move, Music, Palette, Pause, Scissors, SlidersHorizontal,
  Smile, Snowflake, Square, Trash2, Type, Volume2, X, RotateCw, Pencil, Crop, Shapes, Sparkles, Clapperboard, FileAudio,
} from 'lucide-react';
import { useStore, selectedClipOf, type Tool } from '../store';
import { importAndPlace } from '../media';
import { extractAudio, freezeFrame, toggleVoiceover } from '../actions';
import type { Key } from '../i18n';
import type { ReactNode } from 'react';

interface Item { id: string; label: Key; icon: ReactNode; tool?: Tool; run?: () => void; danger?: boolean }

export function ToolStrip() {
  const clip = useStore(selectedClipOf);
  const tool = useStore((s) => s.activeTool);
  const recording = useStore((s) => s.recording);
  const tr = useStore((s) => s.tr);
  const music = useRef<HTMLInputElement>(null);
  const S = () => useStore.getState();

  const pick = (t: Tool) => { S().setTool(S().activeTool === t ? null : t); S().setView('props'); };
  const upT = (fn: (c: NonNullable<typeof clip>) => NonNullable<typeof clip>) => { if (clip) S().updateClip(clip.id, fn); };

  const t = (id: string, label: Key, icon: ReactNode, toolId: Tool): Item => ({ id, label, icon, tool: toolId, run: () => pick(toolId) });
  const a = (id: string, label: Key, icon: ReactNode, run: () => void, danger = false): Item => ({ id, label, icon, run, danger });

  const split = a('split', 'toolSplit', <Scissors />, () => S().splitAtPlayhead());
  const copy = a('copy', 'toolCopy', <Copy />, () => S().duplicateSelected());
  const del = a('del', 'toolDelete', <Trash2 />, () => S().deleteSelected(), true);
  const flip = a('flip', 'toolFlip', <FlipHorizontal2 />, () => upT((c) => ({ ...c, transform: { ...c.transform, flipX: !c.transform.flipX } })));
  const rotate = a('rot', 'toolRotate', <RotateCw />, () => upT((c) => ({ ...c, transform: { ...c.transform, rotation: ((c.transform.rotation + 270) % 360) - 180 } })));

  let items: Item[];
  if (!clip) {
    items = [
      a('add', 'toolAdd', <ImagePlus />, () => { S().setLeftTab('media'); S().setView('media'); S().setTool(null); }),
      a('text', 'toolText', <Type />, () => { S().setLeftTab('text'); S().setView('media'); S().setTool(null); }),
      t('stickers', 'toolStickers', <Smile />, 'stickers'),
      t('canvas', 'toolCanvas', <Square />, 'canvas'),
      a('music', 'toolMusic', <Music />, () => music.current?.click()),
      recording ? a('voice', 'toolStop', <Pause />, () => void toggleVoiceover(), true) : a('voice', 'toolVoice', <Mic />, () => void toggleVoiceover()),
    ];
  } else if (clip.kind === 'video') {
    items = [split, t('speed', 'toolSpeed', <Gauge />, 'speed'), t('volume', 'toolVolume', <Volume2 />, 'volume'), t('filter', 'toolFilter', <Palette />, 'filter'),
      t('adjust', 'toolAdjust', <SlidersHorizontal />, 'adjust'), t('effects', 'toolEffects', <Sparkles />, 'effects'), t('fade', 'toolFade', <Blend />, 'fade'),
      t('pos', 'toolPosition', <Move />, 'position'), t('crop', 'toolCrop', <Crop />, 'crop'), t('mask', 'toolMask', <Shapes />, 'mask'),
      t('chroma', 'toolChroma', <Clapperboard />, 'chroma'), a('extract', 'toolExtract', <FileAudio />, extractAudio),
      flip, rotate, a('freeze', 'toolFreeze', <Snowflake />, () => void freezeFrame()), copy, del];
  } else if (clip.kind === 'image') {
    items = [split, t('filter', 'toolFilter', <Palette />, 'filter'), t('adjust', 'toolAdjust', <SlidersHorizontal />, 'adjust'), t('effects', 'toolEffects', <Sparkles />, 'effects'),
      t('fade', 'toolFade', <Blend />, 'fade'), t('pos', 'toolPosition', <Move />, 'position'), t('crop', 'toolCrop', <Crop />, 'crop'), t('mask', 'toolMask', <Shapes />, 'mask'),
      flip, rotate, copy, del];
  } else if (clip.kind === 'audio') {
    items = [split, t('volume', 'toolVolume', <AudioLines />, 'volume'), t('speed', 'toolSpeed', <Gauge />, 'speed'), t('fade', 'toolFade', <Blend />, 'fade'), copy, del];
  } else {
    items = [t('edit', 'toolEdit', <Pencil />, 'text'), t('pos', 'toolPosition', <Move />, 'position'), t('fade', 'toolFade', <Blend />, 'fade'), split, copy, del];
  }

  return (
    <nav className="toolstrip" aria-label="Tools">
      {clip && (
        <button className="tool" onClick={() => S().select(null)}><X /><span>{tr('close')}</span></button>
      )}
      {items.map((it) => (
        <button key={it.id} className={`tool${it.danger ? ' danger' : ''}`} aria-pressed={it.tool ? tool === it.tool : undefined} onClick={it.run}>
          {it.icon}<span>{tr(it.label)}</span>
        </button>
      ))}
      <input ref={music} type="file" hidden multiple accept="audio/*" onChange={(e) => { void importAndPlace([...(e.target.files ?? [])]); e.target.value = ''; }} />
    </nav>
  );
}
