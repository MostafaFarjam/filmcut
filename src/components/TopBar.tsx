import { Download, Keyboard, Languages, Moon, Redo2, Sun, Undo2, FilePlus2 } from 'lucide-react';
import { useStore } from '../store';
import { Tip } from './ui';
import { clearAll } from '../storage';
import { engine } from '../engine';

export function TopBar() {
  const name = useStore((s) => s.project.name);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const lang = useStore((s) => s.lang);
  const theme = useStore((s) => s.theme);
  const tr = useStore((s) => s.tr);
  const clips = useStore((s) => s.project.clips.length);

  const newProject = async () => {
    if (clips > 0 && !window.confirm(tr('confirmClear'))) return;
    engine.pause();
    useStore.getState().resetProject();
    await clearAll().catch(() => undefined);
  };

  return (
    <header className="topbar">
      <div className="brand">
        <svg viewBox="0 0 64 64" aria-hidden><rect x="2" y="2" width="60" height="60" rx="12" fill="currentColor" /><path d="M14 22h36M14 42h36M26 14l-6 36M44 14l-6 36" style={{ stroke: 'var(--bg)' }} strokeWidth="5" strokeLinecap="round" fill="none" /></svg>
        <span className="hide-narrow">{tr('appName')}</span>
      </div>
      <span className="sep" />
      <input className="name-input" value={name} aria-label={tr('projectName')} placeholder={tr('untitled')}
        onChange={(e) => useStore.getState().patch((p) => ({ ...p, name: e.target.value }))} />
      <span className="grow" />
      <Tip label={tr('clearProject')}><button className="btn ghost icon" aria-label={tr('clearProject')} onClick={newProject}><FilePlus2 /></button></Tip>
      <Tip label={tr('undo')} kbd="Ctrl Z"><button className="btn ghost icon" aria-label={tr('undo')} disabled={!canUndo} onClick={() => useStore.getState().undo()}><Undo2 /></button></Tip>
      <Tip label={tr('redo')} kbd="Ctrl Shift Z"><button className="btn ghost icon" aria-label={tr('redo')} disabled={!canRedo} onClick={() => useStore.getState().redo()}><Redo2 /></button></Tip>
      <span className="sep" />
      <Tip label={tr('shortcuts')} kbd="?"><button className="btn ghost icon" aria-label={tr('shortcuts')} onClick={() => useStore.getState().setHelpOpen(true)}><Keyboard /></button></Tip>
      <Tip label={tr('theme')}>
        <button className="btn ghost icon" aria-label={tr('theme')} onClick={() => useStore.getState().setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun /> : <Moon />}
        </button>
      </Tip>
      <Tip label={tr('language')}>
        <button className="btn ghost" onClick={() => useStore.getState().setLang(lang === 'fa' ? 'en' : 'fa')}>
          <Languages />{lang === 'fa' ? 'English' : 'فارسی'}
        </button>
      </Tip>
      <button className="btn primary" disabled={clips === 0} onClick={() => useStore.getState().setExportOpen(true)}><Download />{tr('export')}</button>
    </header>
  );
}
