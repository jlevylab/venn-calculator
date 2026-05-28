import { useRef, useState } from 'react';
import type { Keyword } from '../types';
import { extractAxes, type FrameworkExtraction } from '../pipeline/extractAxes';
import { parsePdf } from '../pipeline/pdf';

interface Props {
  initialCount: 3 | 4;
  onAdopt: (axes: Keyword[], summary: string, source: string, fullText: string) => void;
  onClose: () => void;
}

export function FrameworkPanel({ initialCount, onAdopt, onClose }: Props) {
  const [text, setText] = useState('');
  const [pdfName, setPdfName] = useState<string | null>(null);
  const [count, setCount] = useState<3 | 4>(initialCount);
  const [phase, setPhase] = useState<'idle' | 'parsing' | 'extracting' | 'error'>('idle');
  const [error, setError] = useState('');
  const [result, setResult] = useState<FrameworkExtraction | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setPhase('parsing');
    setError('');
    try {
      const { fullText } = await parsePdf(file);
      setText(fullText);
      setPdfName(file.name);
      setPhase('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase('error');
    }
  };

  const handleExtract = async () => {
    if (!text.trim()) return;
    setPhase('extracting');
    setError('');
    try {
      const data = await extractAxes(text, count);
      setResult(data);
      setPhase('idle');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase('error');
    }
  };

  const handleAdopt = () => {
    if (!result) return;
    const source = pdfName ?? 'pasted text';
    onAdopt(result.axes, result.summary, source, text);
  };

  const busy = phase === 'parsing' || phase === 'extracting';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="mono small">FRAMEWORK DOCUMENT</span>
          <button className="modal-close" onClick={onClose} aria-label="close">
            ×
          </button>
        </div>

        <div className="modal-body">
          <p className="modal-hint">
            Paste text or drop a PDF (a workshop program, RFP, review article, roadmap…).
            Claude proposes {count} axes that span the framework's intellectual space.
          </p>

          <textarea
            className="modal-textarea"
            placeholder="Paste framework text here…"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (pdfName) setPdfName(null);
            }}
            rows={6}
            disabled={busy}
          />

          <div
            className="pdf-drop modal-pdf-drop"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f) handleFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
          >
            <span className="mono small">PDF</span>
            <span className="pdf-prompt">
              {pdfName ? pdfName : 'drop, click, or use the textarea above'}
            </span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
                e.target.value = '';
              }}
              disabled={busy}
            />
          </div>

          <div className="modal-row">
            <span className="mono small">AXES</span>
            <div className="axis-count-toggle">
              <button
                type="button"
                className={count === 3 ? 'active' : ''}
                onClick={() => setCount(3)}
                disabled={busy}
              >
                3
              </button>
              <button
                type="button"
                className={count === 4 ? 'active' : ''}
                onClick={() => setCount(4)}
                disabled={busy}
              >
                4
              </button>
            </div>
            <button
              type="button"
              className="modal-primary"
              onClick={handleExtract}
              disabled={busy || !text.trim()}
            >
              {phase === 'extracting' ? 'extracting…' : phase === 'parsing' ? 'parsing PDF…' : 'extract axes'}
            </button>
          </div>

          {error && <div className="modal-error">{error}</div>}

          {result && (
            <div className="framework-result">
              <div className="framework-summary">
                <span className="mono small">SUMMARY</span>
                <div>{result.summary}</div>
              </div>
              <div className="framework-axes">
                <span className="mono small">PROPOSED AXES</span>
                {result.axes.map((a) => (
                  <div key={a.key} className="framework-axis">
                    <span className="swatch" style={{ background: a.color }} />
                    <span className="framework-axis-name" style={{ color: a.color }}>
                      {a.name}
                    </span>
                    <span className="framework-axis-desc">{a.description}</span>
                  </div>
                ))}
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="modal-secondary"
                  onClick={handleExtract}
                  disabled={busy}
                >
                  regenerate
                </button>
                <button
                  type="button"
                  className="modal-primary"
                  onClick={handleAdopt}
                  disabled={busy}
                >
                  use these axes →
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
