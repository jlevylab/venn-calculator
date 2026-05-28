import { useEffect, useRef, useState } from 'react';

type Mode = 'doi' | 'pdf' | 'pitch';

interface Props {
  onDoi: (doi: string) => void;
  onPdf: (file: File) => void;
  onPitch: (text: string) => void;
  busy: boolean;
}

function looksLikePdf(file: File): boolean {
  if (file.type === 'application/pdf') return true;
  return /\.pdf$/i.test(file.name);
}

export function PaperInput({ onDoi, onPdf, onPitch, busy }: Props) {
  const [mode, setMode] = useState<Mode>('doi');
  const [doi, setDoi] = useState('');
  const [pitch, setPitch] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDoiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
    if (trimmed) onDoi(trimmed);
  };

  const tryFile = (file: File | null | undefined) => {
    if (!file) return false;
    if (!looksLikePdf(file)) {
      console.warn('[paper-input] ignoring non-PDF file:', file.name, file.type);
      return false;
    }
    onPdf(file);
    return true;
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (busy) return;
    tryFile(e.dataTransfer.files[0]);
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        const hasFile = Array.from(e.clipboardData?.files ?? []).length > 0;
        if (!hasFile) return;
      }
      const file = e.clipboardData?.files?.[0];
      if (file && tryFile(file)) e.preventDefault();
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [busy]);

  return (
    <div className="paper-input">
      <div className="paper-input-tabs">
        {(['doi', 'pdf', 'pitch'] as Mode[]).map((m) => (
          <button
            key={m}
            type="button"
            className={`paper-input-tab ${mode === m ? 'active' : ''}`}
            onClick={() => setMode(m)}
          >
            {m === 'doi' ? 'DOI / URL' : m === 'pdf' ? 'PDF' : 'Pitch'}
          </button>
        ))}
      </div>

      {mode === 'doi' && (
        <form className="doi-form" onSubmit={handleDoiSubmit}>
          <input
            type="text"
            value={doi}
            onChange={(e) => setDoi(e.target.value)}
            placeholder="10.1038/nature14398 · arxiv.org/abs/2401.12345 · 2401.12345"
            disabled={busy}
          />
          <button type="submit" disabled={busy || !doi.trim()}>
            fetch
          </button>
        </form>
      )}

      {mode === 'pdf' && (
        <div
          className={`pdf-drop ${dragging ? 'dragging' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          title="Drop, click, or paste (Ctrl+V) a PDF"
        >
          <span className="pdf-prompt">drop, click, or paste (Ctrl+V) a PDF</span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            ref={fileInputRef}
            style={{ display: 'none' }}
            onChange={(e) => {
              tryFile(e.target.files?.[0]);
              e.target.value = '';
            }}
            disabled={busy}
          />
        </div>
      )}

      {mode === 'pitch' && (
        <form
          className="pitch-form"
          onSubmit={(e) => {
            e.preventDefault();
            const t = pitch.trim();
            if (t) onPitch(t);
          }}
        >
          <textarea
            placeholder="Paste a paragraph, abstract, slide content, or research idea pitch…"
            value={pitch}
            onChange={(e) => setPitch(e.target.value)}
            rows={3}
            disabled={busy}
          />
          <button type="submit" disabled={busy || !pitch.trim()}>
            score pitch
          </button>
        </form>
      )}
    </div>
  );
}
