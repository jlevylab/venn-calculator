import type { CompareResult, Framework, PaperState } from '../types';

interface CompareInput {
  a: Framework;
  b: Framework;
  paper?: PaperState | null;
}

interface RawResponse {
  ok: boolean;
  data?: CompareResult;
  error?: string;
}

export async function compareFrameworks(input: CompareInput): Promise<CompareResult> {
  const res = await fetch('/api/compare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      frameworkA: {
        name: input.a.name,
        summary: input.a.summary,
        fullText: input.a.fullText,
        axes: input.a.axes.map((k) => ({ key: k.key, name: k.name, description: k.description })),
      },
      frameworkB: {
        name: input.b.name,
        summary: input.b.summary,
        fullText: input.b.fullText,
        axes: input.b.axes.map((k) => ({ key: k.key, name: k.name, description: k.description })),
      },
      paper: input.paper
        ? {
            title: input.paper.title,
            authors: input.paper.authors,
            ref: input.paper.ref,
            abstract: input.paper.abstract,
            fullText: input.paper.fullText,
          }
        : undefined,
    }),
  });
  const body = (await res.json()) as RawResponse;
  if (!body.ok || !body.data) {
    throw new Error(body.error ?? `compare failed (HTTP ${res.status})`);
  }
  return body.data;
}
