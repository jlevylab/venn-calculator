import * as pdfjsLib from 'pdfjs-dist';
// Bundle the worker as its own chunk; Vite spins it up as a real Worker.
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?worker';
import type { PaperState } from '../types';

pdfjsLib.GlobalWorkerOptions.workerPort = new PdfWorker();

interface ParseResult {
  paper: PaperState;
  fullText: string;
}

export async function parsePdf(file: File): Promise<ParseResult> {
  const buf = await file.arrayBuffer();
  const doc = await pdfjsLib.getDocument({ data: buf }).promise;

  const pages: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const text = await page.getTextContent();
    const items = text.items as Array<{ str?: string }>;
    pages.push(items.map((it) => it.str ?? '').join(' '));
  }

  const fullText = pages.join('\n\n');

  // Heuristic: first non-empty line of page 1 is usually the title.
  const firstPage = pages[0] ?? '';
  const lines = firstPage
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const guessTitle = lines[0]?.slice(0, 240) ?? file.name.replace(/\.pdf$/i, '');

  // First paragraph after a likely abstract marker, if any.
  const abstractMatch = firstPage.match(
    /abstract[:\s]+([\s\S]{0,1500}?)(?:\n\n|introduction|keywords|©|copyright)/i
  );

  return {
    paper: {
      title: guessTitle,
      authors: '',
      ref: file.name,
      abstract: abstractMatch ? abstractMatch[1].trim().slice(0, 1500) : undefined,
      fullText,
      source: 'pdf',
    },
    fullText,
  };
}
