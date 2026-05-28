import { useCallback, useMemo, useState } from 'react';
import { KeywordsBar } from './components/KeywordsBar';
import { PaperInput } from './components/PaperInput';
import { PaperCard } from './components/PaperCard';
import { AxisWeights } from './components/AxisWeights';
import { Tweaks } from './components/Tweaks';
import { StatusBar } from './components/StatusBar';
import { FrameworkPanel } from './components/FrameworkPanel';
import { FrameworkTabs } from './components/FrameworkTabs';
import { CompareFrameworks } from './components/CompareFrameworks';
import { Collapsible } from './components/Collapsible';
import { VennDiagram } from './diagram/VennDiagram';
import { fingerprint } from './diagram/geometry';
import { fetchCrossref } from './pipeline/crossref';
import { arxivIdFrom, fetchArxiv, fetchPdfViaProxy } from './pipeline/arxiv';
import { parsePdf } from './pipeline/pdf';
import { scorePaper } from './pipeline/score';
import type {
  Framework,
  FrameworkScore,
  Keyword,
  PaperState,
  ScoreResponse,
  ScoresByFramework,
  ScoringStatus,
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

const EMPTY_SCORE = (keywords: Keyword[]): FrameworkScore => ({
  weights: Object.fromEntries(keywords.map((k) => [k.key, 0])),
  rationales: {},
  tldr: '',
  refined: false,
});

function clamp(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export default function App() {
  const [manualKeywords, setManualKeywords] = useState<Keyword[]>(DEFAULT_3);
  const [frameworks, setFrameworks] = useState<Framework[]>([]);
  const [activeFrameworkId, setActiveFrameworkId] = useState<string | null>(null);
  const [paper, setPaper] = useState<PaperState | null>(null);
  const [scores, setScores] = useState<ScoresByFramework>({});
  const [status, setStatus] = useState<ScoringStatus>({ phase: 'idle' });
  const [showAnchors, setShowAnchors] = useState(false);
  const [showCentroid, setShowCentroid] = useState(false);
  const [showFrameworkPanel, setShowFrameworkPanel] = useState(false);

  // Derived: the active "set of axes" — either from a loaded framework or the manual ones
  const activeFramework = useMemo(
    () => frameworks.find((f) => f.id === activeFrameworkId) ?? null,
    [frameworks, activeFrameworkId]
  );
  const keywords = activeFramework ? activeFramework.axes : manualKeywords;

  // Active scores — key into scores map by framework id ("manual" when no framework)
  const activeScoreKey = activeFrameworkId ?? 'manual';
  const activeScore = scores[activeScoreKey] ?? EMPTY_SCORE(keywords);

  const setActiveScore = useCallback(
    (key: string, score: FrameworkScore) => {
      setScores((prev) => ({ ...prev, [key]: score }));
    },
    []
  );

  // ─── Score the paper against a single framework (or manual) ──────────────
  const scoreAgainst = useCallback(
    async (
      subject: PaperState,
      fwKey: string,
      fwAxes: Keyword[],
      fwForScorer: Framework | null
    ) => {
      const quick = await scorePaper({
        mode: 'quick',
        keywords: fwAxes,
        paper: subject,
        framework: fwForScorer,
      });
      const quickScore = applyResponse(quick, fwAxes);
      if (quickScore) {
        setActiveScore(fwKey, { ...quickScore, refined: false });
      }
      const deep = await scorePaper({
        mode: 'deep',
        keywords: fwAxes,
        paper: subject,
        framework: fwForScorer,
      });
      const deepScore = applyResponse(deep, fwAxes);
      if (deepScore) {
        setActiveScore(fwKey, { ...deepScore, refined: true });
      }
    },
    [setActiveScore]
  );

  // Run the scoring pipeline against the active framework AND every loaded framework.
  // Caching makes the per-framework cost small after the first call.
  const runPipeline = useCallback(
    async (subject: PaperState) => {
      const targets: Array<{ key: string; axes: Keyword[]; framework: Framework | null }> = [];
      if (frameworks.length === 0) {
        targets.push({ key: 'manual', axes: manualKeywords, framework: null });
      } else {
        for (const f of frameworks) {
          targets.push({ key: f.id, axes: f.axes, framework: f });
        }
        // Only score manual axes too if the user is actively on manual mode.
        if (activeFrameworkId === null) {
          targets.push({ key: 'manual', axes: manualKeywords, framework: null });
        }
      }

      try {
        // Score active first so user sees results fastest
        const ordered = [...targets].sort((a) =>
          a.key === activeScoreKey ? -1 : 1
        );
        for (const t of ordered) {
          const isActive = t.key === activeScoreKey;
          setStatus({
            phase: 'quick',
            message: `scoring vs ${labelFor(t.key, frameworks)}…${isActive ? ' (active)' : ''}`,
          });
          await scoreAgainst(subject, t.key, t.axes, t.framework);
        }
        setStatus({ phase: 'done', refined: true });
      } catch (err) {
        console.error('[pipeline]', err);
        setStatus({
          phase: 'error',
          message: err instanceof Error ? err.message : String(err),
        });
      }
    },
    [activeFrameworkId, activeScoreKey, frameworks, manualKeywords, scoreAgainst]
  );

  // ─── Input handlers ──────────────────────────────────────────────────────
  const handleQuery = useCallback(
    async (rawInput: string) => {
      const input = rawInput.trim();
      if (!input) return;
      try {
        const arxivId = arxivIdFrom(input);
        if (arxivId) {
          setStatus({ phase: 'fetching', message: `fetching arXiv:${arxivId}…` });
          const { paper: arxivPaper, pdfUrl } = await fetchArxiv(arxivId);
          setPaper(arxivPaper);
          let paperWithText = arxivPaper;
          try {
            setStatus({ phase: 'fetching', message: `downloading ${arxivId}.pdf…` });
            const file = await fetchPdfViaProxy(
              pdfUrl,
              `${arxivId.replace(/\//g, '_')}.pdf`
            );
            const parsed = await parsePdf(file);
            paperWithText = { ...arxivPaper, fullText: parsed.fullText };
            setPaper(paperWithText);
          } catch (pdfErr) {
            console.warn('[arxiv] PDF fetch failed:', pdfErr);
          }
          await runPipeline(paperWithText);
          return;
        }

        const doi = input.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
        if (/^10\.\d{4,9}\//.test(doi)) {
          setStatus({ phase: 'fetching', message: `fetching ${doi} from Crossref…` });
          const newPaper = await fetchCrossref(doi);
          setPaper(newPaper);
          await runPipeline(newPaper);
          return;
        }

        throw new Error(
          'Unrecognized input. Paste a DOI, arXiv URL/id, or drop a PDF.'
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
        await runPipeline(newPaper);
      } catch (err) {
        console.error('[pdf]', err);
        setStatus({
          phase: 'error',
          message: `PDF parse failed: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    },
    [runPipeline]
  );

  const handlePitch = useCallback(
    async (text: string) => {
      const subject: PaperState = {
        title: '(pitch)',
        authors: '',
        ref: 'pasted pitch text',
        abstract: text,
        fullText: text,
        source: 'pitch',
      };
      setPaper(subject);
      await runPipeline(subject);
    },
    [runPipeline]
  );

  // ─── Framework management ────────────────────────────────────────────────
  const handleAdoptFramework = useCallback(
    (axes: Keyword[], summary: string, source: string, fullText: string) => {
      const id = `fw_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const fw: Framework = {
        id,
        name: source,
        summary,
        fullText,
        axes,
        createdAt: Date.now(),
      };
      setFrameworks((prev) => [...prev, fw]);
      setActiveFrameworkId(id);
      setShowFrameworkPanel(false);
      setStatus({ phase: 'idle' });
      // If a paper is already loaded, score it against the new framework.
      if (paper) {
        void (async () => {
          setStatus({ phase: 'quick', message: `scoring vs ${source}…` });
          try {
            await scoreAgainst(paper, id, axes, fw);
            setStatus({ phase: 'done', refined: true });
          } catch (err) {
            setStatus({
              phase: 'error',
              message: err instanceof Error ? err.message : String(err),
            });
          }
        })();
      }
    },
    [paper, scoreAgainst]
  );

  const handleRemoveFramework = useCallback(
    (id: string) => {
      setFrameworks((prev) => prev.filter((f) => f.id !== id));
      setScores((prev) => {
        const { [id]: _drop, ...rest } = prev;
        return rest;
      });
      if (activeFrameworkId === id) setActiveFrameworkId(null);
    },
    [activeFrameworkId]
  );

  const handleAxisCountChange = useCallback((n: 3 | 4) => {
    const next = n === 4 ? DEFAULT_4 : DEFAULT_3;
    setManualKeywords(next);
    setActiveFrameworkId(null);
    setScores((prev) => ({ ...prev, manual: EMPTY_SCORE(next) }));
  }, []);

  // ─── UI helpers ──────────────────────────────────────────────────────────
  const handleWeightChange = useCallback(
    (key: string, weight: number) => {
      setScores((prev) => ({
        ...prev,
        [activeScoreKey]: {
          ...(prev[activeScoreKey] ?? EMPTY_SCORE(keywords)),
          weights: {
            ...(prev[activeScoreKey]?.weights ?? {}),
            [key]: weight,
          },
        },
      }));
    },
    [activeScoreKey, keywords]
  );

  const busy =
    status.phase === 'fetching' ||
    status.phase === 'quick' ||
    status.phase === 'deep' ||
    status.phase === 'comparing';
  const fp = fingerprint(keywords, activeScore.weights);

  return (
    <div className="app">
      <FrameworkTabs
        frameworks={frameworks}
        activeId={activeFrameworkId}
        onSelect={setActiveFrameworkId}
        onRemove={handleRemoveFramework}
        onAdd={() => setShowFrameworkPanel(true)}
      />

      <Collapsible title="AXES" defaultOpen={true} meta={<span className="mono small">{keywords.map((k) => k.name).join(' · ')}</span>}>
        <KeywordsBar
          keywords={keywords}
          onChange={activeFramework ? () => {} : setManualKeywords}
          onAxisCountChange={handleAxisCountChange}
          framework={
            activeFramework
              ? { summary: activeFramework.summary, source: activeFramework.name }
              : null
          }
          onOpenFramework={() => setShowFrameworkPanel(true)}
          onClearFramework={() => setActiveFrameworkId(null)}
        />
      </Collapsible>

      <Collapsible title="PAPER / PITCH" defaultOpen={true} meta={paper && <span className="mono small">{paper.title?.slice(0, 70) ?? ''}</span>}>
        <PaperInput
          onDoi={handleQuery}
          onPdf={handlePdf}
          onPitch={handlePitch}
          busy={busy}
        />
      </Collapsible>

      <StatusBar status={status} />

      <main className="layout">
        <section className="stage">
          <VennDiagram
            keywords={keywords}
            weights={activeScore.weights}
            showAnchors={showAnchors}
            showCentroid={showCentroid}
          />
        </section>
        <aside className="aside">
          <PaperCard paper={paper} tldr={activeScore.tldr} />
          <AxisWeights
            keywords={keywords}
            weights={activeScore.weights}
            rationales={activeScore.rationales}
            onChange={handleWeightChange}
          />
          {frameworks.length >= 2 && (
            <Collapsible title="COMPARE FRAMEWORKS" defaultOpen={false}>
              <CompareFrameworks
                frameworks={frameworks}
                activeId={activeFrameworkId}
                paper={paper}
              />
            </Collapsible>
          )}
          <Collapsible title="DIAGRAM TWEAKS" defaultOpen={false}>
            <Tweaks
              showAnchors={showAnchors}
              showCentroid={showCentroid}
              onToggleAnchors={setShowAnchors}
              onToggleCentroid={setShowCentroid}
            />
          </Collapsible>
        </aside>
      </main>

      {showFrameworkPanel && (
        <FrameworkPanel
          initialCount={keywords.length === 4 ? 4 : 3}
          onAdopt={handleAdoptFramework}
          onClose={() => setShowFrameworkPanel(false)}
        />
      )}

      <footer className="app-footer mono">
        <span>
          diameter ∝ involvement · overlap ⇒ shared themes
          {activeFramework ? ` · in ${activeFramework.name}'s frame` : ''}
        </span>
        <span>fingerprint {fp}</span>
      </footer>
    </div>
  );
}

function applyResponse(
  res: ScoreResponse,
  keywords: Keyword[]
): FrameworkScore | null {
  if (!res.ok || !res.data) return null;
  const weights: Record<string, number> = {};
  const rationales: Record<string, string> = {};
  for (const k of keywords) weights[k.key] = 0;
  for (const [key, val] of Object.entries(res.data.axes)) {
    weights[key] = clamp(val.weight);
    rationales[key] = val.rationale;
  }
  return {
    weights,
    rationales,
    tldr: res.data.tldr,
    refined: false,
  };
}

function labelFor(key: string, frameworks: Framework[]): string {
  if (key === 'manual') return 'manual axes';
  return frameworks.find((f) => f.id === key)?.name ?? key;
}
