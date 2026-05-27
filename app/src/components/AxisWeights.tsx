import type { Keyword, Rationales, Weights } from '../types';

interface Props {
  keywords: Keyword[];
  weights: Weights;
  rationales: Rationales;
  onChange: (key: string, weight: number) => void;
}

export function AxisWeights({ keywords, weights, rationales, onChange }: Props) {
  const sum = keywords.reduce((acc, k) => acc + (weights[k.key] ?? 0), 0);

  return (
    <div className="axis-weights">
      <div className="section-header">
        <span>AXIS WEIGHTS</span>
        <span className="section-meta mono">Σ {sum.toFixed(2)}</span>
      </div>
      {keywords.map((k) => {
        const w = weights[k.key] ?? 0;
        return (
          <div key={k.key} className="dim">
            <div className="dim-header">
              <span className="swatch" style={{ background: k.color }} />
              <span className="dim-name">{k.name}</span>
              <span className="dim-score mono">{w.toFixed(2)}</span>
            </div>
            <div className="dim-bar">
              <div
                className="dim-bar-fill"
                style={{ width: `${w * 100}%`, background: k.color }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={w}
              onChange={(e) => onChange(k.key, parseFloat(e.target.value))}
              className="dim-slider"
              style={{ accentColor: k.color }}
            />
            {rationales[k.key] && (
              <div className="dim-rationale">{rationales[k.key]}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}
