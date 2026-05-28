import type { Keyword } from '../types';

export interface FrameworkExtraction {
  summary: string;
  axes: Keyword[];
}

interface RawResponse {
  ok: boolean;
  data?: FrameworkExtraction;
  error?: string;
}

export async function extractAxes(
  document: string,
  axisCount?: 3 | 4
): Promise<FrameworkExtraction> {
  const res = await fetch('/api/extract-axes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ document, axisCount }),
  });
  const body = (await res.json()) as RawResponse;
  if (!body.ok || !body.data) {
    throw new Error(body.error ?? `extract-axes failed (HTTP ${res.status})`);
  }
  return body.data;
}
