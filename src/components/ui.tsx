import { useRef, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { useStore } from '../store';

export function Kbd({ keys }: { keys: string }) {
  return <>{keys.split(' ').map((k, i) => <kbd key={i}>{k}</kbd>)}</>;
}

export function Tip({ label, kbd, up, children }: { label: string; kbd?: string; up?: boolean; children: ReactNode }) {
  return (
    <span className={`tip${up ? ' up' : ''}`}>
      {children}
      <span className="tip-bubble" role="tooltip">{label}{kbd && <Kbd keys={kbd} />}</span>
    </span>
  );
}

export function Section({ title, defaultOpen = true, children }: { title: string; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <details className="section" open={defaultOpen}>
      <summary><ChevronRight />{title}</summary>
      <div className="section-body">{children}</div>
    </details>
  );
}

/** One history entry per drag/keyboard gesture instead of one per change event. */
function useGesture() {
  const armed = useRef(true);
  return {
    begin: () => {
      if (armed.current) { useStore.getState().checkpoint(); armed.current = false; }
    },
    end: () => { armed.current = true; },
  };
}

interface SliderProps {
  label: string; value: number; min: number; max: number; step?: number;
  onChange: (v: number) => void; format?: (v: number) => string; resetTo?: number; extra?: ReactNode;
}

export function Slider({ label, value, min, max, step = 0.01, onChange, format, resetTo, extra }: SliderProps) {
  const g = useGesture();
  const id = useRef(Math.random().toString(36).slice(2));
  return (
    <div className="field">
      <div className="field-row">
        <label htmlFor={id.current} onDoubleClick={() => { if (resetTo !== undefined) { useStore.getState().checkpoint(); onChange(resetTo); } }}>{label}</label>
        <span className="field-end">{extra}<output>{format ? format(value) : value}</output></span>
      </div>
      <input
        id={id.current} type="range" min={min} max={max} step={step} value={value}
        onPointerDown={g.end} onKeyDown={g.end}
        onChange={(e) => { g.begin(); onChange(Number(e.target.value)); }}
        onPointerUp={(e) => { g.end(); e.currentTarget.blur(); }} onBlur={g.end} onKeyUp={g.end}
      />
    </div>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const g = useGesture();
  return (
    <div className="field-row">
      <label style={{ color: 'var(--muted)', fontSize: 12 }}>{label}</label>
      <input type="color" value={value || '#000000'}
        onPointerDown={g.end} onBlur={g.end}
        onChange={(e) => { g.begin(); onChange(e.target.value); }} />
    </div>
  );
}

export function Segmented<T extends string | number>({ value, options, onChange }: {
  value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void;
}) {
  return (
    <div className="seg" role="group">
      {options.map((o) => (
        <button key={String(o.value)} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}
