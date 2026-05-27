import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import Anthropic from '@anthropic-ai/sdk';

interface PluginOptions {
  apiKey?: string;
}

interface KeywordIn {
  key: string;
  name: string;
  description?: string;
}

interface PaperIn {
  title?: string;
  authors?: string;
  ref?: string;
  abstract?: string;
  fullText?: string;
}

interface ScoreRequest {
  mode: 'quick' | 'deep';
  keywords: KeywordIn[];
  paper: PaperIn;
}

const SYSTEM_PROMPT_BASE = `You score academic papers along user-defined keyword axes for a Venn-diagram visualization.

For each axis, output a weight between 0 and 1 representing how heavily the paper draws on or contributes to that concept:
- 0.0 — the paper has nothing to do with this axis
- 0.3 — the paper touches the axis tangentially or as background
- 0.6 — the axis is one of several substantial themes in the paper
- 0.9 — the axis is central to the paper's contribution

Also output a one-sentence rationale for each axis. Be specific: cite methods, systems, or claims from the paper rather than restating the axis definition. Use the paper's own vocabulary when possible. Keep rationales under 25 words.

Finally, produce a "tldr" — a single sentence (under 30 words) describing what the paper actually did.

Calibration guidance:
- A score above 0.8 should be reserved for axes the paper is fundamentally about, not just adjacent to.
- A score below 0.2 means there is little to no engagement with the axis; don't use it as a polite "low but not zero".
- Treat the four axes as independent. A paper can be high on all four, or low on all four.`;

function buildSystemPrompt(keywords: KeywordIn[]): string {
  const axisList = keywords
    .map((k) => `- ${k.name} (key: "${k.key}")${k.description ? ` — ${k.description}` : ''}`)
    .join('\n');
  return `${SYSTEM_PROMPT_BASE}

The axes for this workspace are:
${axisList}

Return JSON matching the requested schema. Use the exact axis "key" strings shown above.`;
}

function buildSchema(keywords: KeywordIn[]) {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const k of keywords) {
    // NOTE: structured-output schemas don't accept `minimum`/`maximum`
    // on `number` (per Anthropic docs); the 0..1 range is enforced via
    // the system prompt instead.
    properties[k.key] = {
      type: 'object',
      properties: {
        weight: { type: 'number' },
        rationale: { type: 'string' },
      },
      required: ['weight', 'rationale'],
      additionalProperties: false,
    };
    required.push(k.key);
  }
  return {
    type: 'object',
    properties: {
      tldr: { type: 'string' },
      axes: {
        type: 'object',
        properties,
        required,
        additionalProperties: false,
      },
    },
    required: ['tldr', 'axes'],
    additionalProperties: false,
  };
}

function buildUserContent(paper: PaperIn, mode: 'quick' | 'deep'): string {
  const parts: string[] = [];
  if (paper.title) parts.push(`Title: ${paper.title}`);
  if (paper.authors) parts.push(`Authors: ${paper.authors}`);
  if (paper.ref) parts.push(`Reference: ${paper.ref}`);
  if (paper.abstract) parts.push(`Abstract:\n${paper.abstract}`);
  if (mode === 'deep' && paper.fullText) {
    // Trim to a reasonable size; Sonnet 4.6 can take much more but we don't need it
    const trimmed = paper.fullText.length > 120000
      ? paper.fullText.slice(0, 120000) + '\n\n[...truncated...]'
      : paper.fullText;
    parts.push(`Full text:\n${trimmed}`);
  }
  if (parts.length === 0) parts.push('(no paper content provided)');
  return parts.join('\n\n');
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(data));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

export function anthropicProxyPlugin(options: PluginOptions = {}): Plugin {
  return {
    name: 'anthropic-proxy',
    configureServer(server) {
      const apiKey = options.apiKey;
      if (!apiKey) {
        server.config.logger.warn(
          '[anthropic-proxy] ANTHROPIC_API_KEY not set; /api/score will return 503. ' +
            'Copy .env.example to .env and paste your key.'
        );
      }

      const client = apiKey ? new Anthropic({ apiKey }) : null;

      // Allowlisted PDF fetcher — lets the browser pull arXiv/biorxiv PDFs
      // (which don't send permissive CORS headers) through our dev server.
      server.middlewares.use('/api/proxy-pdf', async (req, res) => {
        if (req.method !== 'GET') {
          sendJson(res, 405, { ok: false, error: 'GET only' });
          return;
        }
        const reqUrl = new URL(req.url ?? '', 'http://x');
        const target = reqUrl.searchParams.get('url');
        if (!target) {
          sendJson(res, 400, { ok: false, error: 'missing ?url=' });
          return;
        }
        let parsed: URL;
        try {
          parsed = new URL(target);
        } catch {
          sendJson(res, 400, { ok: false, error: 'invalid url' });
          return;
        }
        const allowedHosts = ['arxiv.org', 'export.arxiv.org', 'www.biorxiv.org', 'biorxiv.org'];
        if (!allowedHosts.includes(parsed.hostname.toLowerCase())) {
          sendJson(res, 403, {
            ok: false,
            error: `host not on allowlist: ${parsed.hostname}`,
          });
          return;
        }
        try {
          const upstream = await fetch(parsed.toString(), {
            redirect: 'follow',
            headers: { 'User-Agent': 'venn-calculator/0.1 (local dev)' },
          });
          if (!upstream.ok) {
            sendJson(res, 502, {
              ok: false,
              error: `upstream ${upstream.status} ${upstream.statusText}`,
            });
            return;
          }
          const buf = Buffer.from(await upstream.arrayBuffer());
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('Content-Length', String(buf.length));
          res.end(buf);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          sendJson(res, 500, { ok: false, error: msg });
        }
      });

      server.middlewares.use('/api/score', async (req, res) => {
        if (req.method !== 'POST') {
          sendJson(res, 405, { ok: false, error: 'POST only' });
          return;
        }
        if (!client) {
          sendJson(res, 503, {
            ok: false,
            error: 'ANTHROPIC_API_KEY not set. Add it to app/.env and restart the dev server.',
          });
          return;
        }

        try {
          const body = (await readJson(req)) as ScoreRequest;
          const { mode, keywords, paper } = body;

          if (!Array.isArray(keywords) || keywords.length < 3 || keywords.length > 4) {
            sendJson(res, 400, { ok: false, error: 'keywords must be 3 or 4 entries' });
            return;
          }
          if (mode !== 'quick' && mode !== 'deep') {
            sendJson(res, 400, { ok: false, error: 'mode must be quick or deep' });
            return;
          }

          const model = mode === 'deep' ? 'claude-sonnet-4-6' : 'claude-haiku-4-5';
          const system = buildSystemPrompt(keywords);
          const userContent = buildUserContent(paper ?? {}, mode);
          const schema = buildSchema(keywords);

          const t0 = Date.now();
          const response = await client.messages.create({
            model,
            max_tokens: 2048,
            system: [
              {
                type: 'text',
                text: system,
                cache_control: { type: 'ephemeral' },
              },
            ],
            messages: [{ role: 'user', content: userContent }],
            output_config: {
              format: { type: 'json_schema', schema },
            },
          });
          const elapsed = Date.now() - t0;

          const textBlock = response.content.find((b) => b.type === 'text');
          const text = textBlock && textBlock.type === 'text' ? textBlock.text : '{}';

          let parsed: unknown;
          try {
            parsed = JSON.parse(text);
          } catch (e) {
            sendJson(res, 502, {
              ok: false,
              error: 'Model returned non-JSON response',
              raw: text,
            });
            return;
          }

          sendJson(res, 200, {
            ok: true,
            data: parsed,
            meta: {
              model,
              mode,
              elapsedMs: elapsed,
              usage: response.usage,
            },
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          server.config.logger.error(`[anthropic-proxy] ${message}`);
          sendJson(res, 500, { ok: false, error: message });
        }
      });
    },
  };
}
