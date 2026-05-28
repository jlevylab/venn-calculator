import { useState, type ReactNode } from 'react';

interface Props {
  title: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
  /** Optional content rendered on the right side of the header (e.g. badges). */
  meta?: ReactNode;
}

export function Collapsible({ title, children, defaultOpen = true, meta }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`collapsible ${open ? 'open' : 'closed'}`}>
      <button
        type="button"
        className="collapsible-header"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="collapsible-caret">{open ? '▾' : '▸'}</span>
        <span className="collapsible-title">{title}</span>
        {meta && <span className="collapsible-meta">{meta}</span>}
      </button>
      {open && <div className="collapsible-body">{children}</div>}
    </div>
  );
}
