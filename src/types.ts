export type TrackKind = 'video' | 'audio' | 'text';
export type ClipKind = 'video' | 'image' | 'audio' | 'text';
export type MediaKind = 'video' | 'audio' | 'image';

export interface Transform {
  /** Offset from centre, as a percentage of the frame width. */
  x: number;
  /** Offset from centre, as a percentage of the frame height. */
  y: number;
  scale: number;
  /** Degrees. */
  rotation: number;
  opacity: number;
  fit: 'contain' | 'cover';
  flipX?: boolean;
  flipY?: boolean;
}

export type KfProp = 'x' | 'y' | 'scale' | 'rotation' | 'opacity';
export interface Keyframe { t: number; v: number } // t is seconds from the clip start
export type Blend = 'source-over' | 'multiply' | 'screen' | 'overlay' | 'lighten' | 'darken' | 'difference' | 'soft-light' | 'color-dodge';
export type MaskShape = 'none' | 'circle' | 'rounded' | 'heart' | 'star';
export interface Crop { l: number; r: number; t: number; b: number } // percent
export interface Chroma { on: boolean; color: string; tolerance: number; softness: number }
export interface Fx { kind: 'none' | 'glitch' | 'noise' | 'retro'; amount: number }

export interface Look {
  brightness: number; // 1 = unchanged
  contrast: number; // 1 = unchanged
  saturation: number; // 1 = unchanged
  hue: number; // degrees
  temperature: number; // -1 (cool) .. 1 (warm)
  sepia: number; // 0..1
  blur: number; // px at 1080p
  vignette: number; // 0..1
}

export interface TextStyle {
  content: string;
  /** Font size as a percentage of the frame height. */
  size: number;
  color: string;
  weight: 400 | 600 | 800;
  align: 'left' | 'center' | 'right';
  /** Background box colour, or '' for none. */
  box: string;
  boxOpacity: number;
  /** Outline colour, or '' for none. */
  outline: string;
  shadow: boolean;
  font?: string;
  anim?: 'none' | 'slide' | 'pop' | 'type';
}

export interface Clip {
  id: string;
  trackId: string;
  kind: ClipKind;
  mediaId?: string;
  name: string;
  /** Position on the timeline, seconds. */
  start: number;
  /** Length on the timeline, seconds. */
  duration: number;
  /** Offset into the source media, seconds. */
  inPoint: number;
  speed: number;
  volume: number;
  muted: boolean;
  fadeIn: number;
  fadeOut: number;
  transform: Transform;
  look: Look;
  text?: TextStyle;
  crop?: Crop;
  mask?: MaskShape;
  blend?: Blend;
  chroma?: Chroma;
  fx?: Fx;
  keyframes?: Partial<Record<KfProp, Keyframe[]>>;
  /** Voice clean-up: high-pass, presence boost and compression. */
  enhance?: boolean;
}

export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  muted: boolean;
  hidden: boolean;
  locked: boolean;
}

export interface Project {
  version: 1;
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  background: string;
  /** Fill the empty bars with a blurred copy of the picture. */
  bgBlur?: boolean;
  /** Index 0 is the top-most track (drawn last). */
  tracks: Track[];
  clips: Clip[];
}

export interface MediaItem {
  id: string;
  name: string;
  kind: MediaKind;
  duration: number;
  width: number;
  height: number;
  size: number;
  url: string;
  blob: Blob;
  thumb?: string;
  peaks?: number[];
}

/** What is saved to IndexedDB for a media item (the URL is recreated on load). */
export type MediaMeta = Omit<MediaItem, 'url' | 'blob'>;
