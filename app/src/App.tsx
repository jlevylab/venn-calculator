import { useCallback, useState } from 'react';
import { KeywordsBar } from './components/KeywordsBar';
import { PaperInput } from './components/PaperInput';
import { PaperCard } from './components/PaperCard';
import { AxisWeights } from './components/AxisWeights';
import { Tweaks } from './components/Tweaks';
import { StatusBar } from './components/StatusBar';
import { VennDiagram } from './diagram/VennDiagram';
import { fingerprint } from './diagram/geometry';
import { fetchCrossref } from './pipeline/crossref';
import { arxivIdFrom, fetchArxiv, fetchPdfViaProxy } from './pipeline/arxiv';
import { parsePdf } from './pipeline/pdf';
import { scorePaper } from './pipeline/score';
import type {
  Keyword,
  PaperState,
  Rationales,
  ScoreResponse,
  ScoringStatus,
  Weights,
} from './types';

const DEFAULT_3: Keyword[] = [
  { key: 'a', name: 'Correlated', color: '#c84a37' },
  { key: 'b', name: 'Nanoelectronics', color: '#1f5fa8' },
  { key: 'c', name: 'Soft', color: '#5f8c2e' },
];

const DEFAULT_4: Keyword[] = [
  ...DEFAULT_3,
  { key: 'd', name: 'Quantum', color: '#7a3a8c' },
];

const EMPTY_WEIGHTS = (keywords: Keyword[]): Weights =>
  Object.fromEntries(keywords.map((k) => [k.key, 0]));

export default function App() {
  const [keywords, setKeywords] = useState<Keyword[]>(DEFAULT_3);
  const [paper, setPaper] = useState<PaperState | null>(null);
  const [tldr, setTldr] = useState('');
  const [weights, setWeights] = useState<Weights>(EMPTY_WEIGHTS(DEFAULT_3));
  const [rationales, setRationales] = useState<Rationales>({});
  const [status, setStatus] = useState<ScoringStatus>({ phase: 'idle' });
  const [showAnchors, setShowAnchors] = useState(false);
  const [showCentroid, setShowCentroid] = useState(false);

  const handleAxisCountChange = useCallback((n: 3 | 4) => {
    const next = n === 4 ? DEFAULT_4 : DEFAULT_3;
    setKeywords(next);
    setWeights(EMPTY_WEIGHTS(next));
    setRationales({});
  }, []);

  const applyScore = useCallback((res: ScoreResponse, deep: boolean) => {
    if (!res.ok || !res.data) {
      setStatus({ phase: 'error', message: res.error ?? 'Unknown error' });
      return;
    }
    const newWeights: Weights = {};
    const newRationales: Rationales = {};
    for (const [key, val] of Object.entries(res.data.axes)) {
      // Schema can't enforce 0..1, so clamp here.
      newWeights[key] = Math.max(0, Math.min(1, val.weight));
      newRationales[key] = val.rationale;
    }
    setWeights(newWeights);
    setRationales(newRationales);
    setTldr(res.data.tldr);
    setStatus({ phase: 'done', refined: deep });
  }, []);

  const runPipeline = useCallback(
    async (initialPaper: PaperState) => {
      // Quick pass — fast first impression
      setStatus({ phase: 'quick', message: 'quick pass (Haiku 4.5)…' });
      const quick = await scorePaper({ mode: 'quick', keywords, paper: initialPaper });
      applyScore(quick, false);

      // Deep pass — always refine with Sonnet. With a PDF it reads the full
      // text; with just a DOI it re-reads the abstract with a stronger model.
      const deepMsg = initialPaper.fullText
        ? 'deep pass (Sonnet 4.6, full text)…'
        : 'deep pass (Sonnet 4.6, abstract only)…';
      setStatus({ phase: 'deep', message: deepMsg });
      const deep = await scorePaper({ mode: 'deep', keywords, paper: initialPaper });
      applyScore(deep, true);
    },
    [applyScore, keywords]
  );

  const handleQuery = useCallback(
    async (rawInput: string) => {
      const input = rawInput.trim();
      if (!input) return;
      try {
        // Route 1: arXiv (URL or bare id) — fetch metadata + try to grab PDF
        const arxivId = arxivIdFrom(input);
        if (arxivId) {
          setStatus({ phase: 'fetching', message: `fetching arXiv:${arxivId}…` });
          const { paper: arxivPaper, pdfUrl } = await fetchArxiv(arxivId);
          setPaper(arxivPaper);
          setTldr('');

          // Try to also pull the PDF so the deep pass has full text. If the
          // proxy errors out (network, allowlist, etc.), fall back to
          // abstract-only.
          let paperWithText = arxivPaper;
          try {
            setStatus({ phase: 'fetching', message: `downloading ${arxivId}.pdf…` });
            const file = await fetchPdfViaProxy(pdfUrl, `${arxivId.replace(/\//g, '_')}.pdf`);
            const parsed = await parsePdf(file);
            paperWithText = {
              ...arxivPaper,
              fullText: parsed.fullText,
            };
            setPaper(paperWithText);
          } catch (pdfErr) {
            console.warn('[arxiv] PDF fetch failed, abstract-only:', pdfErr);
          }
          await runPipeline(paperWithText);
          return;
        }

        // Route 2: DOI (bare or doi.org URL)
        const doi = input.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
        if (/^10\.\d{4,9}\//.test(doi)) {
          setStatus({ phase: 'fetching', message: `fetching ${doi} from Crossref…` });
          const newPaper = await fetchCrossref(doi);
          setPaper(newPaper);
          setTldr('');
          await runPipeline(newPaper);
          return;
        }

        throw new Error(
          'Unrecognized input. Paste a DOI (e.g. 10.1038/nature14398), an arXiv URL or id, or drop a PDF.'
        );
      } catch (err) {
        console.error('[query]', err);
        setStatus({
          phase: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [runPipeline]
  );

  const handlePdf = useCallback(
    async (file: File) => {
      setStatus({ phase: 'fetching', message: `parsing ${file.name}…` });
      try {
        const { paper: newPaper } = await parsePdf(file);
        setPaper(newPaper);
        setTldr('');
        await runPipeline(newPaper);
      } catch (err) {
        console.error('[pdf] parse failed:', err);
        setStatus({
          phase: 'error',
          message: `PDF parse failed: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    },
    [runPipeline]
  );

  const handleWeightChange = useCallback((key: string, weight: number) => {
    setWeights((w) => ({ ...w, [key]: weight }));
  }, []);

  const busy = status.phase === 'fetching' || status.phase === 'quick' || status.phase === 'deep';
  const fp = fingerprint(keywords, weights);

  return (
    <div className="app">
      <KeywordsBar
        keywords={keywords}
        onChange={setKeywords}
        onAxisCountChange={handleAxisCountChange}
      />

      <PaperInput onDoi={handleQuery} onPdf={handlePdf} busy={busy} />

      <StatusBar status={status} />

      <main className="layout">
        <section className="stage">
          <VennDiagram
            keywords={keywords}
            weights={weights}
            showAnchors={showAnchors}
            showCentroid={showCentroid}
          />
        </section>
        <aside className="aside">
          <PaperCard paper={paper} tldr={tldr} />
          <AxisWeights
            keywords={keywords}
            weights={weights}
            rationales={rationales}
            onChange={handleWeightChange}
          />
          <Tweaks
            showAnchors={showAnchors}
            showCentroid={showCentroid}
            onToggleAnchors={setShowAnchors}
            onToggleCentroid={setShowCentroid}
          />
        </aside>
      </main>

      <footer className="app-footer mono">
        <span>diameter ∝ involvement · overlap ⇒ shared themes</span>
        <span>fingerprint {fp}</span>
      </footer>
    </div>
  );
}
