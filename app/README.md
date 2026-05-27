# Venn Diagram webapp

Generalized version of the prototype in `../Venn Calculator.html` and `../README.md`. Define your own 3 or 4 axes, paste a DOI or drop a PDF, and Claude scores the paper.

## Setup

```sh
cd app
npm install
cp .env.example .env
# Open .env and paste your Anthropic API key
npm run dev
```

Then open the URL Vite prints (default <http://localhost:5173>).

The API key never leaves the dev server — `/api/score` is a Vite middleware that reads `ANTHROPIC_API_KEY` from `.env` and proxies to the Anthropic API.

## How it scores

1. **Quick pass** — Claude Haiku 4.5, ~2s. Takes title + abstract (from Crossref) or first-page text (from PDF). Returns weights + rationale + TL;DR.
2. **Deep pass** — Claude Sonnet 4.6, ~15–30s. Only fires if you upload a PDF. Reads the full text and refines the quick-pass results.

Both passes return structured JSON via the Messages API's `output_config.format` schema.

## Stack

- Vite + React + TypeScript
- `@anthropic-ai/sdk` (server-side only)
- `pdfjs-dist` (PDF parsing in the browser)
- Crossref free API (DOI lookup, CORS-friendly)
