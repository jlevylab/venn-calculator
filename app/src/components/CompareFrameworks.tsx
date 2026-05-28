import { useState } from 'react';
import type { CompareResult, Framework, PaperState } from '../types';
import { compareFrameworks } from '../pipeline/compare';

interface Props {
  frameworks: Framework[];
  activeId: string | null;
  paper: PaperState | null;
}

export function CompareFrameworks({ frameworks, activeId, paper }: Props) {
  const others = frameworks.filter((f) => f.id !== activeId);
  const active = frameworks.find((f) => f.id === activeId) ?? null;
  const [otherId, setOtherId] = useState<string>(others[0]?.id ?? '');
  const [result, setResult] = useState<CompareResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!active || others.length === 0) {
    return (
      <div className="compare-empty">
        Load 2+ frameworks and select one as active to compare.
      </div>
    );
  }

  const other = frameworks.find((f) => f.id === otherId) ?? others[0];

  const handleCompare = async () => {
    if (!active || !other) return;
    setBusy(true);
    setError('');
    try {
      const r = await compareFrameworks({ a: active, b: other, paper });
      setResult(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="compare-panel">
      <div className="compare-controls">
        <span className="mono small">COMPARE</span>
        <span className="compare-label">{active.name}</span>
        <span className="compare-vs">vs</span>
        <select
          value={otherId || others[0].id}
          onChange={(e) => {
            setOtherId(e.target.value);
            setResult(null);
          }}
          disabled={busy}
        >
          {others.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="modal-primary"
          onClick={handleCompare}
          disabled={busy}
        >
          {busy ? 'comparing…' : result ? 'recompare' : paper ? 'compare + wedge' : 'compare'}
        </button>
      </div>

      {error && <div className="modal-error">{error}</div>}

      {result && (
        <div className="compare-result">
          {result.paperWedge && (
            <div className="compare-section">
              <span className="mono small">WHERE THIS PAPER WEDGES</span>
              <div className="compare-prose highlight">{result.paperWedge}</div>
            </div>
          )}

          <div className="compare-section">
            <span className="mono small">AXIS CORRESPONDENCES</span>
            <table className="compare-axes-table">
              <thead>
                <tr>
                  <th>{active.name}</th>
                  <th>{other.name}</th>
                  <th>note</th>
                </tr>
              </thead>
              <tbody>
                {result.axisCorrespondences.map((c, i) => (
                  <tr key={i}>
                    <td>{c.a}</td>
                    <td>{c.b}</td>
                    <td>{c.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="compare-section">
            <span className="mono small">AGREEMENTS</span>
            <div className="compare-prose">{result.agreements}</div>
          </div>

          <div className="compare-section">
            <span className="mono small">DIVERGENCES</span>
            <div className="compare-prose">{result.divergences}</div>
          </div>

          <div className="compare-section">
            <span className="mono small">PRODUCTIVE GAPS</span>
            <div className="compare-prose">{result.productiveGaps}</div>
          </div>
        </div>
      )}
    </div>
  );
}
