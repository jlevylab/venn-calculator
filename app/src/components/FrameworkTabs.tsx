import type { Framework } from '../types';

interface Props {
  frameworks: Framework[];
  activeId: string | null; // null = "manual" / typed axes
  onSelect: (id: string | null) => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
}

export function FrameworkTabs({ frameworks, activeId, onSelect, onRemove, onAdd }: Props) {
  return (
    <div className="framework-tabs">
      <span className="mono small framework-tabs-label">FRAMEWORK</span>
      <button
        type="button"
        className={`framework-tab ${activeId === null ? 'active' : ''}`}
        onClick={() => onSelect(null)}
        title="Manual axes — type your own keywords without a framework document"
      >
        manual
      </button>
      {frameworks.map((f) => (
        <span
          key={f.id}
          className={`framework-tab-wrap ${activeId === f.id ? 'active' : ''}`}
        >
          <button
            type="button"
            className="framework-tab"
            onClick={() => onSelect(f.id)}
            title={f.summary}
          >
            {f.name}
          </button>
          <button
            type="button"
            className="framework-tab-x"
            onClick={() => onRemove(f.id)}
            title={`remove ${f.name}`}
          >
            ×
          </button>
        </span>
      ))}
      <button type="button" className="framework-tab-add" onClick={onAdd}>
        + add framework
      </button>
    </div>
  );
}
