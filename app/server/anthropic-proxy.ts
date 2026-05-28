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
  /** Optional full text of the framework document the axes come from. */
  frameworkText?: string;
  /** Optional human-readable framework name (for the system prompt). */
  frameworkName?: string;
}

interface CompareRequest {
  frameworkA: {
    name: string;
    summary?: string;
    fullText: string;
    axes: KeywordIn[];
  };
  frameworkB: {
    name: string;
    summary?: string;
    fullText: string;
    axes: KeywordIn[];
  };
  /** Optional paper/pitch to wedge between the two frameworks. */
  paper?: PaperIn;
}

const SYSTEM_PROMPT_BASE = `You score academic papers along user-defined conceptual axes for a Venn-diagram visualization.

Crucially, the axes are NOT keywords to string-match against. Each axis is a finger pointing at a region of intellectual space — the kind a research community cares about. The reference framework below defines the spirit of that space. Score the paper relative to *that framework's notion* of each axis, not the generic dictionary meaning of the axis name. A paper using polymers in a polymer-rheology study might score low on a "Soft" axis defined inside a quantum-materials framework, because the framework's "Soft" means soft-matter-as-route-to-quantum, not soft-matter-in-general.

For each axis, output:
- weight ∈ [0, 1]:
    0.0 = the paper has nothing to do with the framework's notion of this axis
    0.3 = the paper touches it tangentially
    0.6 = one of several substantial themes
    0.9 = central to what the paper does, in the framework's terms
- rationale: one sentence (≤25 words). Cite the paper's specific methods, systems, or claims and tie them to the framework's vocabulary. Don't restate the axis definition.

Also produce "tldr": one sentence (≤30 words) describing what the paper actually did.

Calibration:
- Reserve weights >0.8 for axes the paper is fundamentally about IN THIS FRAMEWORK'S TERMS, not just adjacent to.
- Weights <0.2 mean little to no engagement with the framework's notion of the axis — don't use them as a polite "low but not zero".
- Treat axes as independent. A paper can be high on all of them, or low on all of them.`;

function buildSystemPrompt(
  keywords: KeywordIn[],
  frameworkText?: string,
  frameworkName?: string
): string {
  const axisList = keywords
    .map((k) => `- ${k.name} (key: "${k.key}")${k.description ? ` — ${k.description}` : ''}`)
    .join('\n');

  let frameworkBlock = '';
  if (frameworkText && frameworkText.trim()) {
    const trimmed =
      frameworkText.length > 30000
        ? frameworkText.slice(0, 30000) + '\n\n[...truncated...]'
        : frameworkText;
    frameworkBlock = `\nReference framework${frameworkName ? ` (${frameworkName})` : ''}:\n---\n${trimmed}\n---\n`;
  }

  return `${SYSTEM_PROMPT_BASE}
${frameworkBlock}
The axes for this workspace are:
${axisList}

Return JSON matching the requested schema. Use the exact axis "key" strings shown above.`;
}

function buildCompareSystemPrompt(): string {
  return `You compare two intellectual frameworks for a Venn-diagram-of-Venn-diagrams analysis.

Each framework is a region of intellectual space defined by a document (workshop program, RFP, review article, personal research program) and a set of 3-4 axes derived from it. Your job:

1. **Axis correspondences** — For each axis in framework A, find the closest axis (or pair of axes) in framework B. If there's no good match, say so explicitly (use "—" as the matched axis name). For each correspondence include a one-sentence note explaining the relationship (overlap, near-match, partial overlap, no analogue).

2. **Agreements** — A short paragraph (≤80 words) describing where the two frameworks see the world similarly. What do they both treat as important?

3. **Divergences** — A short paragraph (≤80 words) describing where they pull in different directions. Different vocabularies for similar ideas? Different aspect emphasized? One values what the other ignores?

4. **Productive gaps** — A short paragraph (≤120 words) describing the *empty space* between the two frameworks: ideas, methods, or questions that neither framework currently centers but that would bridge them. This is where a wedge paper or program could productively sit.

5. (Only if a paper/pitch is provided) **paperWedge** — A paragraph (≤150 words) describing where the specific paper/pitch sits relative to BOTH frameworks. Is it squarely inside one, on the boundary, sitting in a productive gap, or genuinely off-axis to both? Be concrete: cite specific axis names from both frameworks. End with one sentence on the most interesting interpretation.

Be specific. Use both frameworks' vocabulary. Avoid generic praise.`;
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

      // Extract candidate axes from a framework document (workshop program,
      // RFP, review article, etc.). Uses Sonnet — the smarter model is worth
      // it here because the extraction shapes every downstream paper score.
      server.middlewares.use('/api/extract-axes', async (req, res) => {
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
          const body = (await readJson(req)) as { document: string; axisCount?: 3 | 4 };
          const document = (body.document ?? '').trim();
          if (!document) {
            sendJson(res, 400, { ok: false, error: 'missing document' });
            return;
          }
          const countLabel =
            body.axisCount === 3 ? 'exactly 3' : body.axisCount === 4 ? 'exactly 4' : '3 or 4';

          const system = `You analyze a "framework document" — a workshop program, RFP, review article, or research roadmap — and propose ${countLabel} conceptual axes that span its intellectual space.

The axes will become the labeled circles of a Venn-diagram tool used to score how individual research papers fit within this framework. A downstream scorer reads each axis "description" verbatim, so write descriptions in operational terms: what kinds of systems, methods, vocabulary, or claims count as "high" on this axis.

Good axes:
- Display "name" is ONE word when possible, two at most. This is a hard constraint — the name has to fit as a label on a circle. Prefer "Mesostructure" over "Multiscale Structure-Property"; prefer "Quantum" over "Quantum Materials Properties". Put the longer phrasing in the description instead.
- Are conceptually orthogonal — a paper can be high on one and low on the others
- Together span the framework's distinctive intellectual contribution
- Use the framework's own vocabulary where possible

Bad axes:
- Have multi-word display names when a single word would do
- Are too generic ("physics", "materials", "science")
- Overlap heavily with each other (e.g. "soft matter" and "polymers")
- Don't actually appear in the framework
- Are over-fit to a single speaker or session

Also produce a one-sentence "summary" that describes what the framework is, so the user can verify you understood it.

Use lowercase single-token "key" identifiers (e.g. "soft", "quantum", "meso") that the diagram code will use as object keys.`;

          const schema = {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              axes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    key: { type: 'string' },
                    name: { type: 'string' },
                    description: { type: 'string' },
                  },
                  required: ['key', 'name', 'description'],
                  additionalProperties: false,
                },
              },
            },
            required: ['summary', 'axes'],
            additionalProperties: false,
          };

          const trimmed =
            document.length > 80000
              ? document.slice(0, 80000) + '\n\n[...truncated...]'
              : document;

          const t0 = Date.now();
          const response = await client.messages.create({
            model: 'claude-sonnet-4-6',
            max_tokens: 1024,
            system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
            messages: [{ role: 'user', content: `Framework document:\n\n${trimmed}` }],
            output_config: { format: { type: 'json_schema', schema } },
          });
          const elapsed = Date.now() - t0;

          const textBlock = response.content.find((b) => b.type === 'text');
          const text = textBlock && textBlock.type === 'text' ? textBlock.text : '{}';

          let parsed: { summary: string; axes: Array<{ key: string; name: string; description: string }> };
          try {
            parsed = JSON.parse(text);
          } catch {
            sendJson(res, 502, { ok: false, error: 'Model returned non-JSON', raw: text });
            return;
          }

          // Cap at 4, attach default colors (user can re-color later in UI).
          const COLORS = ['#c84a37', '#1f5fa8', '#5f8c2e', '#7a3a8c'];
          const axes = (parsed.axes ?? []).slice(0, 4).map((a, i) => ({
            key: a.key,
            name: a.name,
            description: a.description,
            color: COLORS[i],
          }));

          sendJson(res, 200, {
            ok: true,
            data: { summary: parsed.summary ?? '', axes },
            meta: { model: 'claude-sonnet-4-6', elapsedMs: elapsed, usage: response.usage },
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          server.config.logger.error(`[extract-axes] ${message}`);
          sendJson(res, 500, { ok: false, error: message });
        }
      });

      // Compare two frameworks — "Venn the Venns". Optionally include a
       // paper/pitch and the response also explains where the paper wedges
       // between the two frameworks.
      server.middlewares.use('/api/compare', async (req, res) => {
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
          const body = (await readJson(req)) as CompareRequest;
          const { frameworkA, frameworkB, paper } = body;
          if (!frameworkA || !frameworkB) {
            sendJson(res, 400, { ok: false, error: 'frameworkA and frameworkB required' });
            return;
          }

          const trimFw = (t: string) =>
            t.length > 20000 ? t.slice(0, 20000) + '\n[...truncated...]' : t;

          const axisList = (axes: KeywordIn[]) =>
            axes.map((a) => `  - ${a.name}${a.description ? ` — ${a.description}` : ''}`).join('\n');

          const userParts: string[] = [
            `# Framework A: ${frameworkA.name}`,
            `Axes:\n${axisList(frameworkA.axes)}`,
            `\nSource document:\n${trimFw(frameworkA.fullText)}`,
            `\n# Framework B: ${frameworkB.name}`,
            `Axes:\n${axisList(frameworkB.axes)}`,
            `\nSource document:\n${trimFw(frameworkB.fullText)}`,
          ];
          if (paper) {
            const paperBlock: string[] = ['\n# Paper / pitch to wedge between A and B'];
            if (paper.title) paperBlock.push(`Title: ${paper.title}`);
            if (paper.authors) paperBlock.push(`Authors: ${paper.authors}`);
            if (paper.abstract) paperBlock.push(`Abstract:\n${paper.abstract}`);
            if (paper.fullText)
              paperBlock.push(
                `Full text:\n${paper.fullText.length > 40000 ? paper.fullText.slice(0, 40000) + '\n[...truncated...]' : paper.fullText}`
              );
            userParts.push(paperBlock.join('\n'));
          }

          const schema: Record<string, unknown> = {
            type: 'object',
            properties: {
              axisCorrespondences: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    a: { type: 'string' },
                    b: { type: 'string' },
                    note: { type: 'string' },
                  },
                  required: ['a', 'b', 'note'],
                  additionalProperties: false,
                },
              },
              agreements: { type: 'string' },
              divergences: { type: 'string' },
              productiveGaps: { type: 'string' },
              paperWedge: { type: 'string' },
            },
            required: paper
              ? ['axisCorrespondences', 'agreements', 'divergences', 'productiveGaps', 'paperWedge']
              : ['axisCorrespondences', 'agreements', 'divergences', 'productiveGaps'],
            additionalProperties: false,
          };

          const t0 = Date.now();
          const response = await client.messages.create({
            model: 'claude-sonnet-4-6',
            max_tokens: 2048,
            system: [
              {
                type: 'text',
                text: buildCompareSystemPrompt(),
                cache_control: { type: 'ephemeral' },
              },
            ],
            messages: [{ role: 'user', content: userParts.join('\n') }],
            output_config: { format: { type: 'json_schema', schema } },
          });
          const elapsed = Date.now() - t0;

          const textBlock = response.content.find((b) => b.type === 'text');
          const text = textBlock && textBlock.type === 'text' ? textBlock.text : '{}';
          let parsed: unknown;
          try {
            parsed = JSON.parse(text);
          } catch {
            sendJson(res, 502, { ok: false, error: 'Model returned non-JSON', raw: text });
            return;
          }
          sendJson(res, 200, {
            ok: true,
            data: parsed,
            meta: { model: 'claude-sonnet-4-6', elapsedMs: elapsed, usage: response.usage },
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          server.config.logger.error(`[compare] ${message}`);
          sendJson(res, 500, { ok: false, error: message });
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
          const system = buildSystemPrompt(keywords, body.frameworkText, body.frameworkName);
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
