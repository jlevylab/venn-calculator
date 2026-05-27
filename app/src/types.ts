export interface Keyword {
  key: string;
  name: string;
  color: string;
  description?: string;
}

export type Weights = Record<string, number>;
export type Rationales = Record<string, string>;

export interface PaperState {
  title: string;
  authors: string;
  ref: string;
  abstract?: string;
  fullText?: string;
  source: 'doi' | 'pdf' | 'manual';
}

export type ScoringStatus =
  | { phase: 'idle' }
  | { phase: 'fetching'; message: string }
  | { phase: 'quick'; message: string }
  | { phase: 'deep'; message: string }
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
