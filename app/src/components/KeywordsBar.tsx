import type { Keyword } from '../types';

interface Props {
  keywords: Keyword[];
  onChange: (next: Keyword[]) => void;
  onAxisCountChange: (n: 3 | 4) => void;
}

export function KeywordsBar({ keywords, onChange, onAxisCountChange }: Props) {
  const updateName = (i: number, name: string) => {
    const next = [...keywords];
    next[i] = { ...next[i], name };
    onChange(next);
  };

  return (
    <div className="keywords-bar">
      <div className="keywords-label">
        <span className="mono small">AXES</span>
        <div className="axis-count-toggle">
          <button
            type="button"
            className={keywords.length === 3 ? 'active' : ''}
            onClick={() => onAxisCountChange(3)}
          >
            3
          </button>
          <button
            type="button"
            className={keywords.length === 4 ? 'active' : ''}
            onClick={() => onAxisCountChange(4)}
          >
            4
          </button>
        </div>
      </div>
      <div className="keywords-inputs">
        {keywords.map((k, i) => (
          <div key={k.key} className="keyword-input">
            <span className="swatch" style={{ background: k.color }} />
            <input
              type="text"
              value={k.name}
              onChange={(e) => updateName(i, e.target.value)}
              placeholder={`Axis ${i + 1}`}
              style={{ color: k.color }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
