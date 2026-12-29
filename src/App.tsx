import { useEffect } from 'react';
import { useStore } from './store';
import { engine } from './engine';
import { loadAllMedia, loadProject, saveProject } from './storage';
import { TopBar } from './components/TopBar';
import { LeftPanel } from './components/LeftPanel';
import { Stage } from './components/Stage';
import { Inspector } from './components/Inspector';
import { Transport } from './components/Transport';
import { Timeline } from './components/Timeline';
import { ToolStrip } from './components/ToolStrip';
import { ExportDialog, HelpDialog, Toasts } from './components/Dialogs';
import { clipEnd, frameStep } from './ops';
import { restoreFonts } from './fonts';
import { initDesktop } from './desktop';

function useBoot() {
  useEffect(() => {
    engine.init();
    void restoreFonts();
    initDesktop();
    (async () => {
      try {
        const [p, m] = await Promise.all([loadProject(), loadAllMedia()]);
        // Drop clips whose media no longer exists so a half-restored project never breaks playback.
        const ids = new Set(m.map((x) => x.id));
        const clean = p && { ...p, clips: p.clips.filter((c) => c.kind === 'text' || (c.mediaId && ids.has(c.mediaId))) };
        useStore.getState().hydrate(clean, m);
      } catch {
        useStore.getState().hydrate(undefined, []);
      }
    })();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = useStore.subscribe((s, prev) => {
      if (s.project === prev.project || !s.loaded) return;
      clearTimeout(timer);
      timer = setTimeout(() => { saveProject(useStore.getState().project).catch(() => undefined); }, 700);
    });
    return () => { unsub(); clearTimeout(timer); };
  }, []);

  const lang = useStore((s) => s.lang);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    document.title = lang === 'fa' ? 'فیلم‌کات' : 'FilmCut';
  }, [lang]);
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.tagName === 'INPUT' && (el as HTMLInputElement).type !== 'range' && (el as HTMLInputElement).type !== 'checkbox'
        || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
      if (typing) return;
      if (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'range' && ['ArrowLeft', 'ArrowRight', 'Home', 'End', ' '].includes(e.key)) return;
      const s = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const fps = s.project.fps;
      const key = e.key.toLowerCase();
      const handled = (fn: () => void) => { e.preventDefault(); fn(); };
      if (s.exportOpen) return;
      if (mod && key === 'z') return handled(() => (e.shiftKey ? s.redo() : s.undo()));
      if (mod && key === 'y') return handled(() => s.redo());
      if (mod && key === 'd') return handled(() => s.duplicateSelected());
      if (mod) return;
      switch (e.key) {
        case ' ': return handled(() => { if (el.tagName === 'BUTTON') (el as HTMLButtonElement).blur(); engine.toggle(); });
        case 'Delete': case 'Backspace': return handled(() => s.deleteSelected(e.shiftKey));
        case 'ArrowLeft': return handled(() => engine.seek(s.playhead - (e.shiftKey ? 1 : frameStep(fps))));
        case 'ArrowRight': return handled(() => engine.seek(s.playhead + (e.shiftKey ? 1 : frameStep(fps))));
        case 'Home': return handled(() => engine.seek(0));
        case 'End': return handled(() => engine.seek(engine.duration));
        case '[': return handled(() => s.trimToPlayhead('start'));
        case ']': return handled(() => s.trimToPlayhead('end'));
        case '+': case '=': return handled(() => s.setZoom(s.zoom * 1.3));
        case '-': return handled(() => s.setZoom(s.zoom / 1.3));
        case '?': return handled(() => s.setHelpOpen(true));
        case 'Escape': return handled(() => s.select(null));
      }
      if (key === 's') handled(() => s.splitAtPlayhead());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export default function App() {
  useBoot();
  useShortcuts();
  const view = useStore((s) => s.view);
  const tr = useStore((s) => s.tr);
  const lang = useStore((s) => s.lang);
  void lang; // re-render on language change

  // Stop playback and release the preview when the tab is closed.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (useStore.getState().playing) e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, []);

  // Keep the playhead valid if the project got shorter.
  useEffect(() => useStore.subscribe((s, prev) => {
    if (s.project.clips !== prev.project.clips) {
      const end = s.project.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
      if (s.playhead > end) s.setPlayhead(end);
    }
  }), []);

  return (
    <div className="app">
      <TopBar />
      <main className="workspace" data-view={view}>
        <LeftPanel />
        <Stage />
        <Inspector />
      </main>
      <div className="mobile-tabs" role="tablist">
        {(['media', 'stage', 'props'] as const).map((v) => (
          <button key={v} role="tab" aria-selected={view === v} onClick={() => useStore.getState().setView(v)}>
            {tr(v === 'media' ? 'viewMedia' : v === 'stage' ? 'viewPreview' : 'viewProps')}
          </button>
        ))}
      </div>
      <Transport />
      <Timeline />
      <ToolStrip />
      <ExportDialog />
      <HelpDialog />
      <Toasts />
    </div>
  );
}
