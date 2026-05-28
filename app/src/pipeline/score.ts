import type { Framework, Keyword, PaperState, ScoreResponse } from '../types';

interface ScoreInput {
  mode: 'quick' | 'deep';
  keywords: Keyword[];
  paper: PaperState;
  /** If provided, the scorer treats this as the framework's intellectual region. */
  framework?: Framework | null;
}

export async function scorePaper(input: ScoreInput): Promise<ScoreResponse> {
  const res = await fetch('/api/score', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: input.mode,
      keywords: input.keywords.map((k) => ({
        key: k.key,
        name: k.name,
        description: k.description,
      })),
      paper: {
        title: input.paper.title,
        authors: input.paper.authors,
        ref: input.paper.ref,
        abstract: input.paper.abstract,
        fullText: input.mode === 'deep' ? input.paper.fullText : undefined,
      },
      frameworkText: input.framework?.fullText,
      frameworkName: input.framework?.name,
    }),
  });
  return (await res.json()) as ScoreResponse;
}
