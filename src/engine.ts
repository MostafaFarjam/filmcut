import { useStore } from './store';
import type { Clip, MediaItem, Project, Transform } from './types';
import { clamp, clipEnd, envelope, lookIsDefault, lookToFilter, projectDuration, transformAt } from './ops';

export const FONT_STACK = '"Vazirmatn Variable","Inter Variable",system-ui,sans-serif';
export const FONT_FAMILIES: Record<string, string> = {
  sans: FONT_STACK,
  serif: 'Georgia, "Times New Roman", "Vazirmatn Variable", serif',
  mono: 'ui-monospace, Menlo, Consolas, "Vazirmatn Variable", monospace',
  display: 'Impact, "Arial Black", "Vazirmatn Variable", sans-serif',
  hand: '"Segoe Print", "Bradley Hand", "Comic Sans MS", "Vazirmatn Variable", cursive',
};
export const fontFamily = (key?: string) =>
  !key ? FONT_STACK : key.startsWith('custom:') ? `"${key.slice(7)}", ${FONT_STACK}` : FONT_FAMILIES[key] ?? FONT_STACK;

/** Small seeded generator so glitch/noise are stable for a given moment in time. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

type MediaEl = HTMLVideoElement | HTMLAudioElement;
interface Entry { el: MediaEl; mediaId: string; node?: MediaElementAudioSourceNode; gain?: GainNode; enh?: boolean }
export interface Bounds { cx: number; cy: number; w: number; h: number; rot: number }

export interface ExportOptions { fps: number; videoBitsPerSecond: number; mimeType: string; width: number; height: number }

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

  private sizeOverride?: { w: number; h: number };

  private resize(p: Project) {
    const w = this.sizeOverride?.w ?? p.width;
    const h = this.sizeOverride?.h ?? p.height;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = this.scratch.width = w;
      this.canvas.height = this.scratch.height = h;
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
    e.node.connect(e.gain);
    this.wire(e, false);
  }

  /** gain -> master, optionally through a voice clean-up chain (high-pass, presence boost, compressor). */
  private wire(e: Entry, enhance: boolean) {
    if (!this.audio || !e.gain) return;
    const { ctx, master } = this.audio;
    e.gain.disconnect();
    if (enhance) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 90;
      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking'; presence.frequency.value = 3200; presence.Q.value = 0.9; presence.gain.value = 3.5;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -26; comp.ratio.value = 3.5; comp.attack.value = 0.005; comp.release.value = 0.18;
      e.gain.connect(hp).connect(presence).connect(comp).connect(master);
    } else {
      e.gain.connect(master);
    }
    e.enh = enhance;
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
          if (!!e.enh !== !!c.enhance) this.wire(e, !!c.enhance);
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

  /** "Blur background": a dimmed, blurred, zoomed copy of the picture behind everything. */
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

  private place(tr: Transform, W: number, H: number) {
    const { ctx } = this;
    const cx = W / 2 + (tr.x / 100) * W;
    const cy = H / 2 + (tr.y / 100) * H;
    ctx.translate(cx, cy);
    ctx.rotate((tr.rotation * Math.PI) / 180);
    ctx.scale(tr.scale * (tr.flipX ? -1 : 1), tr.scale * (tr.flipY ? -1 : 1));
    return { cx, cy };
  }

  private drawVisual(c: Clip, t: number, media: Record<string, MediaItem>) {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const got = this.sourceOf(c);
    if (!got || !media[c.mediaId ?? '']) return;
    const tr = transformAt(c, t);
    const cr = c.crop;
    const cl = clamp((cr?.l ?? 0) / 100, 0, 0.9);
    const cRight = clamp((cr?.r ?? 0) / 100, 0, 0.9 - cl);
    const ct = clamp((cr?.t ?? 0) / 100, 0, 0.9);
    const cb = clamp((cr?.b ?? 0) / 100, 0, 0.9 - ct);
    const sx = got.sw * cl;
    const sy = got.sh * ct;
    const sW = got.sw * (1 - cl - cRight);
    const sH = got.sh * (1 - ct - cb);
    const k = tr.fit === 'cover' ? Math.max(W / sW, H / sH) : Math.min(W / sW, H / sH);
    const dw = sW * k;
    const dh = sH * k;
    const alpha = clamp(tr.opacity * envelope(c, t), 0, 1);
    if (alpha <= 0) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    if (c.blend && c.blend !== 'source-over') ctx.globalCompositeOperation = c.blend;
    const { cx, cy } = this.place(tr, W, H);
    const look = c.look;
    const fx = c.fx && c.fx.kind !== 'none' && c.fx.amount > 0 ? c.fx : undefined;
    const chroma = c.chroma?.on ? c.chroma : undefined;
    const mask = c.mask && c.mask !== 'none' ? c.mask : undefined;
    if (lookIsDefault(look) && !fx && !chroma && !mask) {
      ctx.drawImage(got.src, sx, sy, sW, sH, -dw / 2, -dh / 2, dw, dh);
    } else {
      const s = this.sctx;
      s.save();
      s.setTransform(1, 0, 0, 1, 0, 0);
      s.globalAlpha = 1;
      s.clearRect(0, 0, W, H);
      s.globalCompositeOperation = 'source-over';
      s.filter = supportsFilter ? lookToFilter(look, H / 1080) : 'none';
      s.drawImage(got.src, sx, sy, sW, sH, (W - dw) / 2, (H - dh) / 2, dw, dh);
      s.filter = 'none';
      if (chroma) this.applyChroma(chroma);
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
      if (fx) this.applyFx(fx, t);
      if (mask) {
        s.globalCompositeOperation = 'destination-in';
        s.globalAlpha = 1;
        s.fillStyle = '#000';
        this.maskPath(mask, W / 2, H / 2, Math.min(dw, W), Math.min(dh, H));
        s.fill();
      }
      s.restore();
      ctx.drawImage(this.scratch, -W / 2, -H / 2);
    }
    ctx.restore();
    const bw = tr.fit === 'cover' ? W : dw;
    const bh = tr.fit === 'cover' ? H : dh;
    this.bounds.set(c.id, { cx, cy, w: bw * tr.scale, h: bh * tr.scale, rot: tr.rotation });
  }

  /** Make pixels close to the key colour transparent (green screen). Works on the scratch canvas. */
  private applyChroma(ch: { color: string; tolerance: number; softness: number }) {
    const s = this.sctx;
    const W = this.scratch.width;
    const H = this.scratch.height;
    const img = s.getImageData(0, 0, W, H);
    const d = img.data;
    const kr = parseInt(ch.color.slice(1, 3), 16);
    const kg = parseInt(ch.color.slice(3, 5), 16);
    const kb = parseInt(ch.color.slice(5, 7), 16);
    const tol = ch.tolerance * 300;
    const soft = Math.max(1, ch.softness * 200);
    const tol2 = tol * tol;
    const outer2 = (tol + soft) * (tol + soft);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const dr = d[i] - kr;
      const dg = d[i + 1] - kg;
      const db = d[i + 2] - kb;
      const dist2 = dr * dr + dg * dg + db * db;
      if (dist2 <= tol2) { d[i + 3] = 0; continue; }
      if (dist2 < outer2) {
        const a = (Math.sqrt(dist2) - tol) / soft;
        d[i + 3] = d[i + 3] * a;
        // Pull the key colour's spill out of the semi-transparent edge.
        const avg = (d[i] + d[i + 2]) / 2;
        if (kg > kr && kg > kb && d[i + 1] > avg) d[i + 1] = avg;
      }
    }
    s.putImageData(img, 0, 0);
  }

  private noiseTile?: HTMLCanvasElement;
  private tmp = document.createElement('canvas');

  private applyFx(fx: { kind: string; amount: number }, t: number) {
    const s = this.sctx;
    const W = this.scratch.width;
    const H = this.scratch.height;
    const seed = Math.floor(t * 12);
    const rnd = rng(seed * 9973 + 17);
    const noise = (alpha: number) => {
      if (!this.noiseTile) {
        const n = document.createElement('canvas');
        n.width = n.height = 256;
        const nctx = n.getContext('2d')!;
        const im = nctx.createImageData(256, 256);
        for (let i = 0; i < im.data.length; i += 4) {
          const v = Math.random() * 255;
          im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
          im.data[i + 3] = 255;
        }
        nctx.putImageData(im, 0, 0);
        this.noiseTile = n;
      }
      s.save();
      s.globalCompositeOperation = 'source-atop';
      s.globalAlpha = alpha;
      s.translate(-Math.floor(rnd() * 256), -Math.floor(rnd() * 256));
      s.fillStyle = s.createPattern(this.noiseTile, 'repeat')!;
      s.fillRect(0, 0, W + 256, H + 256);
      s.restore();
    };
    if (fx.kind === 'noise') {
      noise(fx.amount * 0.55);
    } else if (fx.kind === 'retro') {
      s.save();
      s.globalCompositeOperation = 'source-atop';
      s.fillStyle = `rgba(255,190,110,${0.18 * fx.amount})`;
      s.fillRect(0, 0, W, H);
      s.fillStyle = `rgba(0,0,0,${0.28 * fx.amount})`;
      const step = Math.max(3, Math.round((H / 1080) * 4));
      for (let y = 0; y < H; y += step * 2) s.fillRect(0, y, W, step);
      s.restore();
      noise(fx.amount * 0.25);
    } else if (fx.kind === 'glitch') {
      const tmp = this.tmp;
      tmp.width = W; tmp.height = H;
      tmp.getContext('2d')!.drawImage(this.scratch, 0, 0);
      const strength = fx.amount;
      // Glitch comes in short bursts so it feels like a fault, not a constant wobble.
      if (rnd() > 0.35 + (1 - strength) * 0.4) {
        const n = 3 + Math.floor(rnd() * 5 * strength);
        s.save();
        s.globalCompositeOperation = 'source-over';
        for (let i = 0; i < n; i++) {
          const y = Math.floor(rnd() * H);
          const h = Math.floor((0.01 + rnd() * 0.06) * H);
          const dx = (rnd() - 0.5) * W * 0.12 * strength;
          s.clearRect(0, y, W, h);
          s.drawImage(tmp, 0, y, W, h, dx, y, W, h);
        }
        s.restore();
      }
      s.save();
      s.globalCompositeOperation = 'lighten';
      s.globalAlpha = 0.45 * strength;
      if (supportsFilter) s.filter = 'hue-rotate(150deg) saturate(3)';
      s.drawImage(tmp, W * 0.006 * strength, 0);
      s.filter = 'none';
      s.restore();
    }
  }

  private maskPath(shape: string, cx: number, cy: number, w: number, h: number) {
    const s = this.sctx;
    const m = Math.min(w, h);
    s.beginPath();
    if (shape === 'circle') {
      s.ellipse(cx, cy, m / 2, m / 2, 0, 0, Math.PI * 2);
    } else if (shape === 'rounded') {
      s.roundRect(cx - w / 2, cy - h / 2, w, h, m * 0.16);
    } else if (shape === 'heart') {
      const r = m / 2;
      const x = cx;
      const y = cy - r * 0.15;
      s.moveTo(x, y + r * 0.95);
      s.bezierCurveTo(x - r * 1.25, y + r * 0.2, x - r * 0.95, y - r * 0.95, x, y - r * 0.35);
      s.bezierCurveTo(x + r * 0.95, y - r * 0.95, x + r * 1.25, y + r * 0.2, x, y + r * 0.95);
      s.closePath();
    } else if (shape === 'star') {
      const R = m / 2;
      for (let i = 0; i < 10; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? R : R * 0.45;
        const px = cx + Math.cos(ang) * rad;
        const py = cy + Math.sin(ang) * rad;
        if (i === 0) s.moveTo(px, py); else s.lineTo(px, py);
      }
      s.closePath();
    }
  }

  private drawText(c: Clip, t: number) {
    const st = c.text;
    if (!st || !st.content.trim()) return;
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const tr = transformAt(c, t);
    let alpha = clamp(tr.opacity * envelope(c, t), 0, 1);
    if (alpha <= 0) return;
    const px = (st.size / 100) * H;
    const family = fontFamily(st.font);
    const font = `${st.weight} ${px}px ${family}`;

    // Entry animation over the first part of the clip.
    const entryDur = Math.min(0.6, c.duration / 3);
    const p = clamp((t - c.start) / entryDur, 0, 1);
    const ease = 1 - Math.pow(1 - p, 3);
    let content = st.content;
    let dy = 0;
    let extraScale = 1;
    if (st.anim === 'slide') { dy = (1 - ease) * px * 1.6; alpha *= ease; }
    else if (st.anim === 'pop') {
      const back = 1 + 2.2 * Math.pow(p - 1, 3) + 1.2 * Math.pow(p - 1, 2);
      extraScale = Math.max(0.01, back);
      alpha *= Math.min(1, p * 3);
    } else if (st.anim === 'type') {
      const chars = Array.from(content);
      const typeDur = Math.min(c.duration * 0.6, chars.length * 0.06);
      const shown = Math.ceil(chars.length * clamp((t - c.start) / Math.max(0.1, typeDur), 0, 1));
      content = chars.slice(0, shown).join('');
      if (!content) return;
    }

    ctx.save();
    ctx.globalAlpha = alpha;
    const { cx, cy } = this.place(tr, W, H);
    ctx.translate(0, dy);
    ctx.scale(extraScale, extraScale);
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.direction = RTL.test(st.content) ? 'rtl' : 'ltr';
    ctx.textAlign = st.align;

    const maxW = W * 0.86;
    const lines: string[] = [];
    for (const para of content.split('\n')) {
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
    this.bounds.set(c.id, { cx, cy, w: (blockW + px * 0.8) * tr.scale, h: (blockH + px * 0.5) * tr.scale, rot: tr.rotation });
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
    this.sizeOverride = { w: opts.width, h: opts.height };
    this.resize(useStore.getState().project);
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
      this.sizeOverride = undefined;
      this.resize(useStore.getState().project);
      this.schedule();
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
    { id: 'mp4', label: 'MP4', ext: 'mp4', mimes: ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'] },
    { id: 'webm', label: 'WebM (VP9)', ext: 'webm', mimes: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] },
  ];
  const out: ExportFormat[] = [];
  for (const c of candidates) {
    const mime = c.mimes.find((m) => MediaRecorder.isTypeSupported(m));
    // Say what is really inside: only an explicit avc1 type guarantees H.264; a bare 'video/mp4' may be VP9.
    if (mime) out.push({ id: c.id, label: c.id === 'mp4' ? (mime.includes('avc1') ? 'MP4 (H.264)' : 'MP4 (VP9)') : c.label, ext: c.ext, mime });
  }
  return out;
}
