import { useEffect, useRef, useState } from 'react';

interface Props {
  onDoi: (doi: string) => void;
  onPdf: (file: File) => void;
  busy: boolean;
}

// Accept anything the browser identifies as a PDF either by MIME or by
// extension — drag-and-drop and clipboard both occasionally report MIME as
// empty or "application/octet-stream".
function looksLikePdf(file: File): boolean {
  if (file.type === 'application/pdf') return true;
  return /\.pdf$/i.test(file.name);
}

export function PaperInput({ onDoi, onPdf, busy }: Props) {
  const [doi, setDoi] = useState('');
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
    const file = e.dataTransfer.files[0];
    tryFile(file);
  };

  // Window-level paste handler — works whether or not the dropzone has focus,
  // which matches what most users expect from "paste a PDF".
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy) return;
      // Don't intercept text pastes into inputs/textareas
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        // …unless the clipboard actually contains a file (a paste into the
        // DOI box of a PDF should still route to the dropzone).
        const hasFile = Array.from(e.clipboardData?.files ?? []).length > 0;
        if (!hasFile) return;
      }
      const file = e.clipboardData?.files?.[0];
      if (file && tryFile(file)) {
        e.preventDefault();
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [busy]);

  return (
    <div className="paper-input">
      <form className="doi-form" onSubmit={handleDoiSubmit}>
        <label className="mono small">DOI / URL</label>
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
      <div
        className={`pdf-drop ${dragging ? 'dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        title="Drop a PDF, click to choose, or paste from clipboard (Ctrl+V)"
      >
        <span className="mono small">PDF</span>
        <span className="pdf-prompt">drop, click, or paste (Ctrl+V)</span>
        <input
          type="file"
          accept="application/pdf,.pdf"
          ref={fileInputRef}
          style={{ display: 'none' }}
          onChange={(e) => {
            const file = e.target.files?.[0];
            tryFile(file);
            e.target.value = '';
          }}
          disabled={busy}
        />
      </div>
    </div>
  );
}
