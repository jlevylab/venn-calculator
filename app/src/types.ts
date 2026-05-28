export interface Keyword {
  key: string;
  name: string;
  color: string;
  /**
   * Operational definition of what counts as "high" on this axis. Either
   * user-typed or AI-extracted from a framework document. Passed verbatim
   * to the scorer's system prompt.
   */
  description?: string;
}

/**
 * A loaded framework — a conceptual region (workshop program, RFP, review
 * article, personal research program, etc.) with derived axes. Each
 * framework can hold the FULL text of its source document so the scorer
 * can ground rationales in the framework's vocabulary rather than just
 * matching axis-name keywords.
 */
export interface Framework {
  id: string;
  /** Display name for the framework (filename, "manual", etc.). */
  name: string;
  /** One-sentence summary the AI produced from the source document. */
  summary: string;
  /** Full source text. Used as cached system-prompt context when scoring. */
  fullText: string;
  /** The 3 or 4 axes derived from this framework. */
  axes: Keyword[];
  createdAt: number;
}

export type Weights = Record<string, number>;
export type Rationales = Record<string, string>;

export interface PaperState {
  title: string;
  authors: string;
  ref: string;
  abstract?: string;
  fullText?: string;
  source: 'doi' | 'pdf' | 'manual' | 'pitch';
}

export interface FrameworkScore {
  weights: Weights;
  rationales: Rationales;
  tldr: string;
  refined: boolean;
}

/** Per-framework scoring results for the currently-loaded subject. */
export type ScoresByFramework = Record<string, FrameworkScore>;

export type ScoringStatus =
  | { phase: 'idle' }
  | { phase: 'fetching'; message: string }
  | { phase: 'quick'; message: string }
  | { phase: 'deep'; message: string }
  | { phase: 'comparing'; message: string }
  | { phase: 'error'; message: string }
  | { phase: 'done'; refined: boolean };

export interface ScoreResponse {
  ok: boolean;
  data?: {
    tldr: string;
    axes: Record<string, { weight: number; rationale: string }>;
  };
  meta?: {
    model: string;
    mode: 'quick' | 'deep';
    elapsedMs: number;
    usage: unknown;
  };
  error?: string;
}

/** Output of the /api/compare endpoint. */
export interface CompareResult {
  axisCorrespondences: Array<{
    a: string; // axis name in framework A
    b: string; // axis name in framework B (or "—" if no good match)
    note: string;
  }>;
  agreements: string;
  divergences: string;
  productiveGaps: string;
  paperWedge?: string;
}
