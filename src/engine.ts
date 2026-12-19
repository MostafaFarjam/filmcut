import { useStore } from './store';
import type { Clip, MediaItem, Project } from './types';
import { clamp, clipEnd, envelope, lookIsDefault, lookToFilter, projectDuration } from './ops';

export const FONT_STACK = '"Vazirmatn Variable","Inter Variable",system-ui,sans-serif';
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

type MediaEl = HTMLVideoElement | HTMLAudioElement;
interface Entry { el: MediaEl; mediaId: string; node?: MediaElementAudioSourceNode; gain?: GainNode }
export interface Bounds { cx: number; cy: number; w: number; h: number; rot: number }

export interface ExportOptions { fps: number; videoBitsPerSecond: number; mimeType: string }

const supportsFilter = (() => {
  try { return 'filter' in document.createElement('canvas').getContext('2d')!; } catch { return false; }
})();
export const canvasFilterSupported = supportsFilter;

class Engine {
  readonly canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d', { alpha: false })!;
  private scratch = document.createElement('canvas');
  private sctx = this.scratch.getContext('2d')!;
  private entries = new Map<string, Entry>();
  private images = new Map<string, HTMLImageElement>();
  bounds = new Map<string, Bounds>();
  private audio?: { ctx: AudioContext; master: GainNode; monitor: GainNode; dest: MediaStreamAudioDestinationNode };
  private raf = 0;
  private playing = false;
  private startWall = 0;
  private startT = 0;
  private pending = false;
  private onEnded?: () => void;

  private inited = false;

  init() {
    if (this.inited) return;
    this.inited = true;
    this.resize(useStore.getState().project);
    this.sync();
    document.fonts?.load(`800 48px ${FONT_STACK}`).then(() => this.schedule()).catch(() => undefined);
    document.fonts?.load(`400 48px ${FONT_STACK}`).catch(() => undefined);
    useStore.subscribe((s, prev) => {
      if (s.project !== prev.project || s.media !== prev.media) {
        this.resize(s.project);
        this.sync();
        this.schedule();
      } else if (s.playhead !== prev.playhead && !this.playing) {
        this.schedule();
      }
    });
  }

  private resize(p: Project) {
    if (this.canvas.width !== p.width || this.canvas.height !== p.height) {
      this.canvas.width = this.scratch.width = p.width;
      this.canvas.height = this.scratch.height = p.height;
    }
  }

  // ---------- media elements ----------
  private sync() {
    const { project, media } = useStore.getState();
    const live = new Set<string>();
    for (const c of project.clips) {
      if (c.kind === 'video' || c.kind === 'audio') {
        const m = c.mediaId ? media[c.mediaId] : undefined;
        if (!m) continue;
        live.add(c.id);
        const existing = this.entries.get(c.id);
        if (existing && existing.mediaId === m.id) continue;
        if (existing) this.dispose(c.id);
        const el = document.createElement(c.kind === 'video' ? 'video' : 'audio') as MediaEl;
        el.preload = 'auto';
        (el as HTMLVideoElement).playsInline = true;
        el.src = m.url;
        el.addEventListener('seeked', () => this.schedule());
        el.addEventListener('loadeddata', () => this.schedule());
        const entry: Entry = { el, mediaId: m.id };
        this.entries.set(c.id, entry);
        if (this.audio) this.connect(entry);
      } else if (c.kind === 'image' && c.mediaId && media[c.mediaId] && !this.images.has(c.mediaId)) {
        const img = new Image();
        img.src = media[c.mediaId].url;
        img.onload = () => this.schedule();
        this.images.set(c.mediaId, img);
      }
    }
    for (const id of [...this.entries.keys()]) if (!live.has(id)) this.dispose(id);
    for (const id of [...this.images.keys()]) if (!media[id]) this.images.delete(id);
  }

  private dispose(id: string) {
    const e = this.entries.get(id);
    if (!e) return;
    e.el.pause();
    e.gain?.disconnect();
    e.node?.disconnect();
    e.el.removeAttribute('src');
    e.el.load();
    this.entries.delete(id);
  }

  ensureAudio() {
    if (!this.audio) {
      const ctx = new AudioContext();
      const master = ctx.createGain();
      const monitor = ctx.createGain();
      const dest = ctx.createMediaStreamDestination();
      master.connect(monitor).connect(ctx.destination);
      master.connect(dest);
      this.audio = { ctx, master, monitor, dest };
      this.entries.forEach((e) => this.connect(e));
    }
    if (this.audio.ctx.state === 'suspended') void this.audio.ctx.resume();
    return this.audio;
  }

  private connect(e: Entry) {
    if (!this.audio || e.node) return;
    e.node = this.audio.ctx.createMediaElementSource(e.el);
    e.gain = this.audio.ctx.createGain();
    e.node.connect(e.gain).connect(this.audio.master);
  }

  // ---------- transport ----------
  get duration() { return projectDuration(useStore.getState().project); }

  play() {
    if (this.playing || this.duration <= 0) return;
    this.ensureAudio();
    if (useStore.getState().playhead >= this.duration - 0.02) useStore.getState().setPlayhead(0);
    this.playing = true;
    this.startT = useStore.getState().playhead;
    this.startWall = performance.now();
    useStore.getState().setPlaying(true);
    this.raf = requestAnimationFrame(this.tick);
  }

  pause() {
    if (!this.playing) { this.silence(); return; }
    this.playing = false;
    cancelAnimationFrame(this.raf);
    useStore.getState().setPlaying(false);
    this.silence();
    this.schedule();
  }

  toggle() { this.playing ? this.pause() : this.play(); }

  seek(t: number) {
    const tt = clamp(t, 0, Math.max(0, this.duration));
    if (this.playing) { this.startT = tt; this.startWall = performance.now(); }
    useStore.getState().setPlayhead(tt);
    this.schedule();
  }

  private silence() { this.entries.forEach((e) => { if (!e.el.paused) e.el.pause(); }); }

  private tick = () => {
    if (!this.playing) return;
    const t = this.startT + (performance.now() - this.startWall) / 1000;
    const dur = this.duration;
    if (t >= dur) {
      useStore.getState().setPlayhead(dur);
      this.frame(dur, false);
      this.pause();
      const cb = this.onEnded;
      this.onEnded = undefined;
      cb?.();
      return;
    }
    useStore.getState().setPlayhead(t);
    this.frame(t, true);
    this.raf = requestAnimationFrame(this.tick);
  };

  schedule() {
    if (this.playing || this.pending) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      if (!this.playing) this.frame(useStore.getState().playhead, false);
    });
  }

  // ---------- per-frame work ----------
  private frame(t: number, playing: boolean) {
    this.syncMedia(t, playing);
    this.draw(t);
  }

  private syncMedia(t: number, playing: boolean) {
    const { project } = useStore.getState();
    const muted = new Set(project.tracks.filter((x) => x.muted).map((x) => x.id));
    for (const c of project.clips) {
      const e = this.entries.get(c.id);
      if (!e) continue;
      const active = t >= c.start && t < clipEnd(c);
      const target = c.inPoint + (t - c.start) * c.speed;
      const el = e.el;
      if (active) {
        const rate = clamp(c.speed, 0.0625, 16);
        if (el.playbackRate !== rate) el.playbackRate = rate;
        if (playing) {
          if (el.paused) {
            if (Math.abs(el.currentTime - target) > 0.05) el.currentTime = target;
            void el.play().catch(() => undefined);
          } else if (Math.abs(el.currentTime - target) > 0.35) {
            el.currentTime = target;
          }
        } else {
          if (!el.paused) el.pause();
          if (Math.abs(el.currentTime - target) > 0.02) el.currentTime = target;
        }
        if (e.gain) {
          const v = c.muted || muted.has(c.trackId) ? 0 : c.volume * envelope(c, t);
          e.gain.gain.value = v;
        }
      } else {
        if (!el.paused) el.pause();
        const ahead = c.start - t;
        if (ahead > 0 && ahead < 1.5 && Math.abs(el.currentTime - c.inPoint) > 0.1) el.currentTime = c.inPoint;
      }
    }
  }

  private draw(t: number) {
    const { project, media } = useStore.getState();
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    ctx.fillStyle = project.background;
    ctx.fillRect(0, 0, W, H);
    this.bounds.clear();
    if (project.bgBlur) this.drawBlurBackdrop(t);
    for (const track of [...project.tracks].reverse()) {
      if (track.hidden || track.kind === 'audio') continue;
      for (const c of project.clips) {
        if (c.trackId !== track.id || t < c.start || t >= clipEnd(c)) continue;
        if (c.kind === 'text') this.drawText(c, t);
        else this.drawVisual(c, t, media);
      }
    }
  }

  private place(c: Clip, W: number, H: number) {
    const { ctx } = this;
    const tr = c.transform;
    const cx = W / 2 + (tr.x / 100) * W;
    const cy = H / 2 + (tr.y / 100) * H;
    ctx.translate(cx, cy);
    ctx.rotate((tr.rotation * Math.PI) / 180);
    ctx.scale(tr.scale * (tr.flipX ? -1 : 1), tr.scale * (tr.flipY ? -1 : 1));
    return { cx, cy };
  }

  private sourceOf(c: Clip): { src: CanvasImageSource; sw: number; sh: number } | undefined {
    if (c.kind === 'video') {
      const el = this.entries.get(c.id)?.el as HTMLVideoElement | undefined;
      if (el && el.readyState >= 2 && el.videoWidth) return { src: el, sw: el.videoWidth, sh: el.videoHeight };
    } else if (c.kind === 'image' && c.mediaId) {
      const img = this.images.get(c.mediaId);
      if (img?.complete && img.naturalWidth) return { src: img, sw: img.naturalWidth, sh: img.naturalHeight };
    }
    return undefined;
  }

  /** InShot-style "blur background": a dimmed, blurred, zoomed copy of the picture behind everything. */
  private drawBlurBackdrop(t: number) {
    const { project } = useStore.getState();
    const { ctx, canvas } = this;
    for (const track of [...project.tracks].reverse()) {
      if (track.hidden || track.kind !== 'video') continue;
      const c = project.clips.find((x) => x.trackId === track.id && t >= x.start && t < clipEnd(x));
      const got = c && this.sourceOf(c);
      if (!got) continue;
      const W = canvas.width; const H = canvas.height;
      const k = Math.max(W / got.sw, H / got.sh) * 1.15;
      ctx.save();
      if (supportsFilter) ctx.filter = `blur(${(H / 1080) * 36}px)`;
      ctx.drawImage(got.src, (W - got.sw * k) / 2, (H - got.sh * k) / 2, got.sw * k, got.sh * k);
      ctx.restore();
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(0, 0, W, H);
      return;
    }
  }

  /** Full-resolution PNG of the video clip's current frame (for Freeze frame). */
  async captureFrame(clipId: string): Promise<Blob | null> {
    this.pause();
    await this.waitReady(2500);
    const el = this.entries.get(clipId)?.el;
    if (!(el instanceof HTMLVideoElement) || !el.videoWidth) return null;
    const c = document.createElement('canvas');
    c.width = el.videoWidth; c.height = el.videoHeight;
    c.getContext('2d')!.drawImage(el, 0, 0);
    return new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
  }

  private drawVisual(c: Clip, t: number, media: Record<string, MediaItem>) {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const got = this.sourceOf(c);
    if (!got || !media[c.mediaId ?? '']) return;
    const { src, sw, sh } = got;
    const tr = c.transform;
    const k = tr.fit === 'cover' ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
    const dw = sw * k;
    const dh = sh * k;
    const alpha = clamp(tr.opacity * envelope(c, t), 0, 1);
    if (alpha <= 0) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    const { cx, cy } = this.place(c, W, H);
    const look = c.look;
    if (lookIsDefault(look)) {
      ctx.drawImage(src, -dw / 2, -dh / 2, dw, dh);
    } else {
      const s = this.sctx;
      s.save();
      s.clearRect(0, 0, W, H);
      s.globalCompositeOperation = 'source-over';
      s.filter = supportsFilter ? lookToFilter(look, H / 1080) : 'none';
      s.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
      s.filter = 'none';
      s.globalCompositeOperation = 'source-atop';
      if (look.temperature !== 0) {
        const a = Math.abs(look.temperature) * 0.28;
        s.fillStyle = look.temperature > 0 ? `rgba(255,150,40,${a})` : `rgba(70,140,255,${a})`;
        s.fillRect(0, 0, W, H);
      }
      if (look.vignette > 0) {
        const r = Math.hypot(W, H) / 2;
        const g = s.createRadialGradient(W / 2, H / 2, r * 0.3, W / 2, H / 2, r * 0.95);
        g.addColorStop(0, 'rgba(0,0,0,0)');
        g.addColorStop(1, `rgba(0,0,0,${look.vignette * 0.9})`);
        s.fillStyle = g;
        s.fillRect(0, 0, W, H);
      }
      s.restore();
      ctx.drawImage(this.scratch, -W / 2, -H / 2);
    }
    ctx.restore();
    const bw = tr.fit === 'cover' ? W : dw;
    const bh = tr.fit === 'cover' ? H : dh;
    this.bounds.set(c.id, { cx, cy, w: bw * tr.scale, h: bh * tr.scale, rot: tr.rotation });
  }

  private drawText(c: Clip, t: number) {
    const st = c.text;
    if (!st || !st.content.trim()) return;
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const alpha = clamp(c.transform.opacity * envelope(c, t), 0, 1);
    if (alpha <= 0) return;
    const px = (st.size / 100) * H;
    const font = `${st.weight} ${px}px ${FONT_STACK}`;
    ctx.save();
    ctx.globalAlpha = alpha;
    const { cx, cy } = this.place(c, W, H);
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.direction = RTL.test(st.content) ? 'rtl' : 'ltr';
    ctx.textAlign = st.align;

    const maxW = W * 0.86;
    const lines: string[] = [];
    for (const para of st.content.split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/)) {
        const test = line ? `${line} ${word}` : word;
        if (line && ctx.measureText(test).width > maxW) { lines.push(line); line = word; } else line = test;
      }
      lines.push(line);
    }
    const lh = px * 1.3;
    const blockH = lines.length * lh;
    const blockW = Math.min(maxW, Math.max(...lines.map((l) => ctx.measureText(l).width)));
    const ax = st.align === 'left' ? -blockW / 2 : st.align === 'right' ? blockW / 2 : 0;

    if (st.box) {
      const pad = px * 0.4;
      ctx.globalAlpha = alpha * st.boxOpacity;
      ctx.fillStyle = st.box;
      ctx.beginPath();
      ctx.roundRect(-blockW / 2 - pad, -blockH / 2 - pad * 0.6, blockW + pad * 2, blockH + pad * 1.2, px * 0.3);
      ctx.fill();
      ctx.globalAlpha = alpha;
    }
    if (st.shadow && !st.box) {
      ctx.shadowColor = 'rgba(0,0,0,0.65)';
      ctx.shadowBlur = px * 0.25;
      ctx.shadowOffsetY = px * 0.05;
    }
    lines.forEach((line, i) => {
      const y = -blockH / 2 + lh * (i + 0.5);
      if (st.outline) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = px * 0.14;
        ctx.strokeStyle = st.outline;
        ctx.strokeText(line, ax, y);
      }
      ctx.fillStyle = st.color;
      ctx.fillText(line, ax, y);
    });
    ctx.restore();
    const s = c.transform.scale;
    this.bounds.set(c.id, { cx, cy, w: (blockW + px * 0.8) * s, h: (blockH + px * 0.5) * s, rot: c.transform.rotation });
  }

  // ---------- export ----------
  private async waitReady(timeoutMs = 4000) {
    const start = performance.now();
    const t = useStore.getState().playhead;
    const { project } = useStore.getState();
    while (performance.now() - start < timeoutMs) {
      this.frame(t, false);
      const ok = project.clips.every((c) => {
        if (c.kind !== 'video' || t < c.start || t >= clipEnd(c)) return true;
        const el = this.entries.get(c.id)?.el;
        return !el || (el.readyState >= 2 && !el.seeking);
      });
      if (ok) return;
      await new Promise((r) => setTimeout(r, 60));
    }
  }

  async exportVideo(opts: ExportOptions, onProgress: (p: number) => void, signal: AbortSignal): Promise<Blob> {
    this.pause();
    const a = this.ensureAudio();
    await a.ctx.resume();
    const dur = this.duration;
    a.monitor.gain.value = 0;
    const stream = this.canvas.captureStream(opts.fps);
    a.dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
    const rec = new MediaRecorder(stream, {
      mimeType: opts.mimeType,
      videoBitsPerSecond: opts.videoBitsPerSecond,
      audioBitsPerSecond: 192_000,
    });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((res) => { rec.onstop = () => res(); });
    const timer = setInterval(() => onProgress(clamp(useStore.getState().playhead / dur, 0, 1)), 200);
    try {
      this.seek(0);
      await this.waitReady();
      rec.start(500);
      await new Promise<void>((resolve) => {
        this.onEnded = resolve;
        signal.addEventListener('abort', () => { this.onEnded = undefined; this.pause(); resolve(); }, { once: true });
        this.play();
      });
      await new Promise((r) => setTimeout(r, 300));
    } finally {
      clearInterval(timer);
      if (rec.state !== 'inactive') rec.stop();
      await stopped;
      stream.getVideoTracks().forEach((tr) => tr.stop());
      a.monitor.gain.value = 1;
    }
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    onProgress(1);
    return new Blob(chunks, { type: opts.mimeType.split(';')[0] });
  }
}

export const engine = new Engine();

export interface ExportFormat { id: string; label: string; ext: string; mime: string }

export function supportedFormats(): ExportFormat[] {
  if (typeof MediaRecorder === 'undefined') return [];
  const candidates: Array<Omit<ExportFormat, 'mime'> & { mimes: string[] }> = [
    { id: 'mp4', label: 'MP4 (H.264)', ext: 'mp4', mimes: ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'] },
    { id: 'webm', label: 'WebM (VP9)', ext: 'webm', mimes: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] },
  ];
  const out: ExportFormat[] = [];
  for (const c of candidates) {
    const mime = c.mimes.find((m) => MediaRecorder.isTypeSupported(m));
    if (mime) out.push({ id: c.id, label: c.label, ext: c.ext, mime });
  }
  return out;
}
