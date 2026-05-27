import type { PaperState } from '../types';

/**
 * Extract an arXiv id from a URL or bare id. Returns null if it doesn't look
 * like arXiv.
 *
 * Accepts:
 *   - https://arxiv.org/abs/2401.12345
 *   - https://arxiv.org/abs/2401.12345v2
 *   - https://arxiv.org/pdf/2401.12345
 *   - https://arxiv.org/pdf/2401.12345.pdf
 *   - https://arxiv.org/html/2401.12345
 *   - 2401.12345 (bare id)
 *   - cond-mat/0701432 (old-style id)
 */
export function arxivIdFrom(input: string): string | null {
  const s = input.trim();
  // Bare new-style id
  if (/^\d{4}\.\d{4,5}(v\d+)?$/.test(s)) return s;
  // Bare old-style id
  if (/^[a-z-]+\/\d{7}(v\d+)?$/i.test(s)) return s;
  // URL forms
  const m = s.match(/arxiv\.org\/(?:abs|pdf|html|ftp\/[^/]+\/papers\/[^/]+)\/([^\s?#]+?)(?:\.pdf)?(?:[?#]|$)/i);
  if (m) return m[1];
  return null;
}

interface ArxivResult {
  paper: PaperState;
  /** URL to the canonical PDF — fetch via the /api/proxy-pdf middleware. */
  pdfUrl: string;
}

function text(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export async function fetchArxiv(id: string): Promise<ArxivResult> {
  const apiUrl = `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}`;
  const res = await fetch(apiUrl);
  if (!res.ok) {
    throw new Error(`arXiv: ${res.status} ${res.statusText}`);
  }
  const xml = await res.text();
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const entry = doc.querySelector('entry');
  if (!entry) {
    throw new Error('arXiv: no entry returned for that id');
  }

  const title = text(entry.querySelector('title'));
  const summary = text(entry.querySelector('summary'));
  const authorNames = Array.from(entry.querySelectorAll('author > name'))
    .map((n) => text(n))
    .filter(Boolean);
  const published = text(entry.querySelector('published')).slice(0, 4);

  const authors =
    authorNames.length === 0
      ? ''
      : authorNames.length <= 3
      ? authorNames.join(', ')
      : `${authorNames[0]} et al.`;

  return {
    paper: {
      title: title || `arXiv:${id}`,
      authors,
      ref: `arXiv:${id}${published ? ` (${published})` : ''}`,
      abstract: summary || undefined,
      source: 'doi', // close enough — it's a remote-fetched metadata source
    },
    pdfUrl: `https://arxiv.org/pdf/${id}`,
  };
}

/**
 * Fetch a PDF through the dev-server proxy (server-side fetch avoids CORS on
 * publisher hosts) and return it as a File suitable for the existing
 * parsePdf pipeline.
 */
export async function fetchPdfViaProxy(url: string, suggestedName: string): Promise<File> {
  const proxyUrl = `/api/proxy-pdf?url=${encodeURIComponent(url)}`;
  const res = await fetch(proxyUrl);
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Could not fetch PDF: ${res.status} ${errText.slice(0, 200)}`);
  }
  const blob = await res.blob();
  return new File([blob], suggestedName, { type: 'application/pdf' });
}
