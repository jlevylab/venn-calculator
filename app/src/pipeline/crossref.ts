import type { PaperState } from '../types';

interface CrossrefAuthor {
  given?: string;
  family?: string;
  name?: string;
}

interface CrossrefWork {
  title?: string[];
  author?: CrossrefAuthor[];
  'container-title'?: string[];
  volume?: string;
  page?: string;
  issued?: { 'date-parts'?: number[][] };
  abstract?: string;
  DOI?: string;
}

interface CrossrefResponse {
  message: CrossrefWork;
}

function formatAuthors(authors: CrossrefAuthor[] | undefined): string {
  if (!authors || authors.length === 0) return '';
  const names = authors.map((a) => {
    if (a.name) return a.name;
    const given = a.given ?? '';
    const family = a.family ?? '';
    return `${given} ${family}`.trim();
  });
  if (names.length <= 3) return names.join(', ');
  return `${names[0]} et al.`;
}

function formatRef(w: CrossrefWork): string {
  const journal = w['container-title']?.[0] ?? '';
  const year = w.issued?.['date-parts']?.[0]?.[0];
  const vol = w.volume ? ` ${w.volume}` : '';
  const pages = w.page ? `, ${w.page}` : '';
  const yr = year ? ` (${year})` : '';
  const doi = w.DOI ? ` · doi:${w.DOI}` : '';
  return `${journal}${vol}${pages}${yr}${doi}`.trim();
}

function stripJatsTags(abstract: string): string {
  return abstract
    .replace(/<jats:[^>]+>/g, '')
    .replace(/<\/jats:[^>]+>/g, '')
    .replace(/<[^>]+>/g, '')
    .trim();
}

export async function fetchCrossref(doi: string): Promise<PaperState> {
  const url = `https://api.crossref.org/works/${encodeURIComponent(doi)}`;
  const res = await fetch(url, {
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`Crossref: ${res.status} ${res.statusText}`);
  }
  const body = (await res.json()) as CrossrefResponse;
  const w = body.message;

  return {
    title: w.title?.[0] ?? '(untitled)',
    authors: formatAuthors(w.author),
    ref: formatRef(w),
    abstract: w.abstract ? stripJatsTags(w.abstract) : undefined,
    source: 'doi',
  };
}
