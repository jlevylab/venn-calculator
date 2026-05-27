# Venn Diagram

A small webapp for scoring an academic paper along **3 or 4 user-defined keyword axes** and visualizing the result as a Venn diagram where each circle's *diameter* is proportional to how much the paper draws on that axis. Drop in a DOI, an arXiv URL, or a PDF; Claude does a quick first pass and then a deeper second pass to refine the weights.

The original design — built for the conceptual mashup of *Correlated*, *Nanoelectronics*, *Soft matter*, and *Quantum* — lives at [`Venn Calculator.html`](Venn%20Calculator.html), opened directly in a browser. The webapp in [`app/`](app/) generalizes that prototype to any axis labels and any paper.

## Run it

```sh
cd app
npm install
cp .env.example .env       # paste your Anthropic API key
npm run dev                # http://localhost:5173
# or, to expose on your LAN:
npm run dev:lan
```

You need an Anthropic API key from <https://console.anthropic.com/settings/keys>. The key stays server-side — a small Vite middleware in [`app/server/anthropic-proxy.ts`](app/server/anthropic-proxy.ts) holds it and proxies the browser's `/api/score` calls.

## What's inside

- [`app/`](app/) — the generalized webapp (Vite + React + TypeScript). See [`app/README.md`](app/README.md) for stack notes and the two-pass pipeline (Haiku 4.5 → Sonnet 4.6).
- [`Venn Calculator.html`](Venn%20Calculator.html) — the original single-file prototype, hand-tuned for the four correlated-nanoelectronics axes. Open it in a 16:9 browser viewport for the intended look. The webapp inherits its design tokens, typography, and diagram math from this file.
- The rest of this README is the design-and-math reference document the webapp was built from. It documents the original 4-axis framework's intended look and behavior; most of it still applies, except the webapp drops the named-intersection vocabulary (kept the diagram clean) and adds generalized 3-or-4-axis support with AI-driven scoring.

---

## Original framework: Overview

The **Venn Calculator** is a visualization and analytic tool for classifying research papers in "correlated nanoelectronics" — the conceptual mashup of four base disciplines: **Correlated**, **Nanoelectronics**, **Soft (matter)**, and **Quantum**. Each paper is scored against these four axes; the scores drive a 4-circle Venn where each circle's *diameter is proportional to the paper's involvement* in that axis. Where the circles physically overlap, named **emergent phenomena** appear (e.g., the overlap of *Correlated* and *Nanoelectronics* is labeled "quantum many-body transport").

The included example paper is **Cheng et al. 2015, *Electron pairing without superconductivity*, Nature 521, 196–199** (LaAlO₃/SrTiO₃ nanowire single-electron transistors) with weights **C 0.92 · N 0.88 · Q 0.78 · S 0.35**.

The tool supports:
- Visualizing any paper as a fingerprint on the 4-axis Venn.
- Live editing of axis weights (sliders in the Tweaks panel).
- A library of presets / regimes to compare paradigms (e.g., "Si MOSFET", "Graphene moiré").
- A controlled vocabulary of "emergent intersections" (pairwise, triple, and 4-way regions).
- Toggleable diagram chrome: intersection labels, anchor outlines, paper-centroid marker.

---

## About the Design Files

The static prototype `Venn Calculator.html` is a **design reference** — pixel-accurate mockup with final colors, typography, spacing, and live interactions. The implementation in `app/` is built from it. **Open it in a 16:9 viewport for the intended look** — the design is hand-tuned to fit a 16:9 area without scrolling.

---

## Fidelity

**High-fidelity (hifi).** The prototype is a pixel-accurate mockup with final colors, typography, spacing, and live interactions. Recreate the UI pixel-perfectly using the target codebase's libraries. Specifically:

- Final colors are the four axis colors plus a paper/ink palette (see *Design Tokens*).
- Typography is **Newsreader** (serif body/heads) + **JetBrains Mono** (mono labels, weights, fingerprints).
- The diagram math (anchor positions, radii, label visibility predicates) is exact — see *Diagram Math* below; reproduce as specified.

---

## Layout

The whole UI fits a **16:9 viewport with no scrolling**. CSS grid fills `100vh` exactly:

```
+--------------------------------------------------------------+
| HEADER (full width, ~85px tall)                              |
| - Pretitle ("VENN CALCULATOR · V1")                          |
| - H1 ("A grammar for *correlated nanoelectronics*") 24px     |
| - Subtitle paragraph w/ inline colored axis names            |
| - Right-aligned meta block (paper, source, fingerprint)      |
+-------------------------------------+------------------------+
|                                     |                        |
| STAGE (1fr)                         | ASIDE (380px)          |
| - Grammar key (bottom-left float)   | - Paper card           |
| - SVG diagram (viewBox 900x640)     | - Axis weights         |
| - axis labels at top/bottom edges   | - Emergent             |
|                                     |   intersections list   |
|                                     |                        |
+-------------------------------------+------------------------+
| FOOTER (full width, ~30px, mono)                             |
+--------------------------------------------------------------+
```

The sidebar `aside` is `overflow: hidden` (NOT scrollable) — content must fit. If a future paper needs more rationale, shrink fonts before allowing scroll.

### Header

- **Background**: `--paper` (#f3ede2). Bottom border: 1px solid `--rule` (#cdc3ae).
- **Padding**: 14px 28px 10px. Grid `1fr auto`, gap 32px, align-items end.
- **Pretitle**: JetBrains Mono 9.5px, letter-spacing 0.18em, uppercase, color `--ink-faint`.
- **H1**: Newsreader 24px, weight 500, letter-spacing -0.015em, line-height 1.05. The phrase "correlated nanoelectronics" is `<em>` with `--ink-mid` color and weight 400.
- **Subtitle**: 11.5px `--ink-mid`, max-width 760px, line-height 1.45. Inline axis names use `.mono` spans colored with their axis colors.
- **Meta block** (right): three `(label, value)` pairs — *Paper*, *Source*, *Fingerprint*. Labels are 9.5px JetBrains Mono uppercase. Values are 11px JetBrains Mono color `--ink`. Fingerprint is computed dynamically (see *Behaviors*).

### Stage (diagram area)

- **Background**: radial gradient `radial-gradient(circle at 50% 48%, rgba(255,255,255,0.55), transparent 55%)` over `--paper`. Right border 1px solid `--rule`.
- **Padding**: 12px. Flexbox centered.
- **SVG**: viewBox `0 0 900 640`, `preserveAspectRatio="xMidYMid meet"`, max-width 920px, max-height 720px, width/height 100%.

The SVG contains these groups (bottom→top):
1. Two **grid crosshair lines** through the center (`stroke: --rule`, dasharray `3 4`, opacity 0.3). x-line: y=320, x=180→720. y-line: x=450, y=60→580.
2. **Anchor outlines** — dashed circles of radius `BASE_R` at each anchor — hidden by default, toggled by `showAnchors`.
3. **The four translucent circles** — opacity 0.55, no blend mode, fill = axis color. Radius dynamic (see *Diagram Math*). Transition `r 600ms cubic-bezier(0.4, 0, 0.2, 1)`. Overlap regions darken via additive stacking of translucent fills.
4. **Intersection labels** — italic Newsreader 11.5px, fill `--ink-mid`, text-anchor middle. The "center" variant (triple- and 4-way) is non-italic weight 600 fill `--ink` 12px. The "this paper" label gets an additional 76×1.5px orange underline rect.
5. **Axis labels** — Newsreader 19px weight 600, colored with axis color, placed at the **top edge** (top circles) or **bottom edge** (bottom circles) of the SVG. The `w = 0.NN` weight readout sits 15px under each name.
6. **Centroid marker** — a 10-point star at the paper's weighted-mean position. **Hidden by default** (toggle in Tweaks).

#### Floating panel over the stage

**Grammar key** (`position: absolute`, bottom 18px, left 22px):
- Max-width 260px, background `rgba(255, 251, 243, 0.82)` with `backdrop-filter: blur(2px)`, 1px solid `--rule-soft`, padding 11px 14px.
- Heading "THE GRAMMAR" in JetBrains Mono 9.5px uppercase.
- Three short paragraphs explaining: (1) circles ∝ axis involvement, (2) intersections = emergent phenomena, (3) ★ marker = centroid (still useful copy even though the marker is off by default).

### Aside (right sidebar, fixed 380px wide)

- **Background**: subtle vertical gradient on warm paper.
- **Padding**: 16px 22px 18px. Vertical flex column, gap 14px. `overflow: hidden` — no scroll.
- **Section headers**: JetBrains Mono 9px uppercase, letter-spacing 0.16em, color `--ink-faint`, with a 1px bottom border `--rule-soft` and an optional right-aligned count/tag.

Three sections:

**1. The Paper card** (compact)
- Title — Newsreader 15.5px weight 500, line-height 1.2.
- Authors — italic 10.5px `--ink-mid`.
- Reference (DOI line) — JetBrains Mono 9.5px `--ink-faint`.
- TL;DR — 11px `--ink-mid`, line-height 1.5, 2px `--rule` left-border, padding-left 10px. **One short sentence.**

**2. Axis weights** (Σ readout in the section header)
- Four `.dim` rows, one per axis:
  - **Header row**: 10px circular color swatch, axis name (Newsreader 12px weight 500), JetBrains Mono 10.5px score.
  - **Bar**: 3px-tall track, fill at `width: w * 100%` in the axis color. Transition `width 400ms`.
  - **Rationale**: 10.5px `--ink-mid`, padded 20px from the left. Single short sentence; inline `<span class="term">` styled in `--ink` for emphasis.

**3. Emergent intersections** (sorted by relevance, one line each)
- 3-column grid: 56px JetBrains Mono 9px op label (e.g., `C∩N`), Newsreader 11px name, right-aligned JetBrains Mono 9.5px score.
- The "this paper" row gets background `rgba(217,122,46,0.10)`, 2px left border `--hi` (#d97a2e), orange weight-600 name, padding 4px 8px, margin-left -8px.

### Footer

- 1px top border `--rule`. Padding 6px 28px.
- JetBrains Mono 10px `--ink-faint`, letter-spacing 0.04em.
- Two flex children: left "Framework: 4-axis Venn · diameter ∝ involvement · overlap ⇒ emergence", right a fingerprint summary.

---

## Diagram Math

The visual is a fixed 4-circle layout where positions never change — only radii do. This is intentional: the user can read a paper's *shape* at a glance, and two papers with the same fingerprint look the same.

### Constants

```ts
const W       = 900;
const H       = 640;
const CX      = 450;   // diagram center x
const CY      = 320;   // diagram center y
const D       = 108;   // anchor offset from center (in each direction)
const BASE_R  = 182;   // circle radius at weight = 1
const MIN_R   = 28;    // minimum rendered radius even if weight ~ 0
```

### Axis anchors and corner directions

| Axis            | Anchor (x, y)                  | Corner direction      | Color    |
|-----------------|--------------------------------|-----------------------|----------|
| Correlated      | (CX − D, CY − D) = (342, 212)  | (−1, −1) top-left     | #c84a37  |
| Nanoelectronics | (CX + D, CY − D) = (558, 212)  | (+1, −1) top-right    | #1f5fa8  |
| Soft            | (CX − D, CY + D) = (342, 428)  | (−1, +1) bottom-left  | #5f8c2e  |
| Quantum         | (CX + D, CY + D) = (558, 428)  | (+1, +1) bottom-right | #7a3a8c  |

### Per-axis radius

```ts
r_i = max(MIN_R, BASE_R * weight_i)
```

Diameter is proportional to involvement weight (0..1). The MIN_R floor keeps low-weight axes visible as a small bubble.

### Axis label position

Labels go on the **top edge** of the SVG for top circles, **bottom edge** for bottom circles — clear of the floating Grammar key. The `w = 0.NN` readout sits 15px under each axis name.

```ts
labelX = anchor.x
labelY = (cornerDir.y < 0) ? 36 : (H - 24)
```

### Centroid (paper's center-of-mass)

```ts
let sx = 0, sy = 0, sw = 0;
for (const axis of AXES) {
  const w = weights[axis.id];
  sx += axis.anchor.x * w;
  sy += axis.anchor.y * w;
  sw += w;
}
centroid = { x: sx / sw, y: sy / sw };
```

Hide if `sw < 0.1` (everything zeroed out) or if `showCentroid` is false (the default).

### Intersection visibility predicate

An intersection label appears only when **both**:
1. **All** of the listed axes have `weight > 0.2` (so a faint axis can't claim a region), and
2. The label's `pos` lies *inside every one of those axes' current circles*:

```ts
function circlesOverlapAtPoint(axisIds, point) {
  return axisIds.every(id => {
    const a = AXES.find(x => x.id === id);
    const r = Math.max(MIN_R, BASE_R * weights[id]);
    const dx = point.x - a.anchor.x;
    const dy = point.y - a.anchor.y;
    return Math.hypot(dx, dy) < r;
  });
}
```

This is what makes the framework honest: if Soft is small enough that it never touches Quantum, "quantum soft matter" simply doesn't appear.

### Emergent-intersection vocabulary (with positions)

```ts
const INTERSECTIONS = [
  { op: ['correlated', 'nano'],                  pos: [CX,         CY - D - 6], label: 'quantum many-body transport' },
  { op: ['nano', 'quantum'],                     pos: [CX + D + 6, CY],         label: 'single-electron / mesoscopic' },
  { op: ['soft', 'quantum'],                     pos: [CX,         CY + D + 6], label: 'quantum soft matter' },
  { op: ['correlated', 'soft'],                  pos: [CX - D - 6, CY],         label: 'polaronic correlations' },
  { op: ['correlated', 'quantum'],               pos: [CX + 30,    CY - 30],    label: 'strongly-correlated SC' },
  { op: ['nano', 'soft'],                        pos: [CX - 30,    CY - 30],    label: 'oxide-interface devices' },
  { op: ['correlated', 'nano', 'quantum'],       pos: [CX + 40,    CY - 26],    label: 'quantum correlated nanoelectronics', center: true },
  { op: ['correlated', 'nano', 'soft', 'quantum'], pos: [CX,       CY + 8],     label: 'this paper', center: true, paper: true },
];
```

This is a starter vocabulary — expect the user (a researcher) to add or refine entries.

### Sidebar emergence-list sort

Each intersection is scored by the product of its axes' weights, then sorted descending:

```ts
score = op.reduce((p, id) => p * weights[id], 1)
```

The "this paper" row is always pinned visually via its special class.

### Fingerprint string

In the header meta block (and footer):

```ts
const sorted = AXES.sort((a, b) => weights[b.id] - weights[a.id]);
const major = sorted.filter(a => weights[a.id] >= 0.5).map(a => a.short).join('·');
const minor = sorted.filter(a => weights[a.id] <  0.5).map(a => a.short).join('·');
fingerprint = minor ? `${major} › ${minor}` : major;
// axis shorts:  C, N, S, Q
```

Σ axis weights is shown as `Σ 2.93` in the Axis weights section header.

---

## Interactions & Behavior

Three live interactions, all in the Tweaks panel (toggled by the host).

### 1. Weight sliders

One range input per axis, `min=0 max=1 step=0.01`. On `input`:
- Update `weights[axis.id]`.
- Re-render SVG (circles, intersection labels, centroid if shown, axis weight readouts).
- Re-render sidebar (bars, scores, emergence-list sort, fingerprint, Σ).
- Circles animate via CSS transition `r 600ms cubic-bezier(0.4, 0, 0.2, 1)`.

### 2. Presets

A row of buttons in the Tweaks panel:
- **Cheng 2015 (this paper)** — `{C: 0.92, N: 0.88, S: 0.35, Q: 0.78}`
- **Bulk SrTiO₃ SC (1964)** — `{C: 0.55, N: 0.10, S: 0.55, Q: 0.75}`
- **Cuprate high-T_c** — `{C: 0.95, N: 0.05, S: 0.45, Q: 0.80}`
- **Si MOSFET** — `{C: 0.15, N: 0.90, S: 0.05, Q: 0.25}`
- **Graphene moiré** — `{C: 0.85, N: 0.85, S: 0.20, Q: 0.80}`
- **Cold-atom BEC** — `{C: 0.75, N: 0.05, S: 0.10, Q: 0.95}`

Clicking a preset replaces the whole `weights` object and triggers a full re-render.

### 3. Toggles

- `show intersection labels` — when off, the entire intersection-label layer is empty.
- `show full-weight outlines` — when on, the dashed BASE_R outlines render in each axis color, so the user can see how much of each axis the current paper "fills".
- `show ★ centroid marker` — when on, a small star is drawn at the paper's weighted-mean position with a `centroid` label. **Off by default** — most users find the diagram cleaner without it.

### Hover / focus

Mostly a static reading surface, but the real implementation should support:
- Preset buttons: bg `--paper-2` (#ebe3d4), on hover bg `--paper`, border darkens to `--rule`.
- Sliders: `accent-color: --ink`.
- Tweaks close button (×): pointer cursor.
- Emergence-list rows are non-interactive in v1 but designed to become clickable (each could open a list of papers in that region).

---

## State Management

Minimal local state, one object:

```ts
interface PaperState {
  paper: {
    title: string;
    authors: string;
    ref: string;        // e.g. "Nature 521, 196–199 (14 May 2015) · doi:10.1038/nature14398"
    tldr: string;
  };
  weights: {
    correlated: number;     // 0..1
    nano:       number;
    soft:       number;
    quantum:    number;
  };
  rationale: Record<AxisId, string>;  // HTML-allowed strings
  showIntersections: boolean;         // default true
  showAnchors:       boolean;         // default false
  showCentroid:      boolean;         // default false
}
```

Derived (computed each render, not stored): circle radii, intersection visibility flags, centroid, emergence scores, fingerprint, Σ.

Persistence (recommended): a `papers` collection (id-keyed) in `localStorage` or backing store. Current paper id can live in the URL hash for shareable links (`#paper=cheng2015`).

---

## Design Tokens

### Colors

```css
--paper:        #f3ede2;
--paper-2:      #ebe3d4;
--ink:          #1b1814;
--ink-mid:      #4a443d;
--ink-faint:    #7b7466;
--rule:         #cdc3ae;
--rule-soft:    #ddd3bf;

/* Axis colors */
--c-correlated: #c84a37;  /* warm red */
--c-nano:       #1f5fa8;  /* deep blue */
--c-soft:       #5f8c2e;  /* olive green */
--c-quantum:    #7a3a8c;  /* violet */

/* Accent */
--hi:           #d97a2e;  /* used for "this paper" pin */
```

Circle opacity: `0.55`. No blend mode. Stage wash: `radial-gradient(circle at 50% 48%, rgba(255,255,255,0.55), transparent 55%)`.

### Typography

- **Newsreader** (Google Fonts, italic + 400/500/600/700, opsz 6..72) — body, headings, axis labels, intersection labels, sidebar text, paper title.
- **JetBrains Mono** (Google Fonts, 400/500) — pretitle, mono labels, weight readouts, fingerprint, scores, footer.

Sizes:
- H1: 24px / 500
- Paper title: 15.5px / 500
- Section headers (sidebar): 9px mono / 500 / uppercase, letter-spacing 0.16em
- Axis label (SVG): 19px / 600
- Intersection label (SVG): 11.5px italic; "center" variant 12px non-italic 600
- Axis weight (SVG): 10px mono, letter-spacing 0.04em
- Sidebar body: 10.5px–12px
- Pretitle: 9.5px mono uppercase, letter-spacing 0.18em
- Footer: 10px mono, letter-spacing 0.04em

### Spacing

- Header padding: 14px 28px 10px
- Stage padding: 12px
- Aside padding: 16px 22px 18px
- Footer padding: 6px 28px
- Section vertical rhythm: 14px gap inside aside; 6px between `.dim` rows; 4px between emergence items.

### Borders & dividers

- 1px `--rule` between major regions (header bottom, footer top, stage/aside).
- 1px `--rule-soft` under section headers and around the floating grammar panel.
- 2px left accent borders (`--rule` on the paper TL;DR, `--hi` on the "this paper" row).

### Shadows

- Tweaks panel: `box-shadow: 0 8px 28px rgba(40, 30, 15, 0.18)`.
- Floating panels: no shadow, just translucent paper background.

### Border radius

Square corners throughout — only the SVG circles, small color swatches, and bar fills are rounded:
- Color swatches: `border-radius: 50%`.
- Bar track/fill: `border-radius: 1.5px`.
- Centroid star path: `M 0,-9 L 2.6,-2.8 L 9,-2.8 L 3.8,1 L 5.6,7.4 L 0,3.6 L -5.6,7.4 L -3.8,1 L -9,-2.8 L -2.6,-2.8 Z`.

### Transitions

- Circle radius: `r 600ms cubic-bezier(0.4, 0, 0.2, 1)`.
- Sidebar bar fill width: `width 400ms`.
- Circle opacity: `300ms`.

---

## Assets

No raster images. The diagram is entirely SVG drawn from primitives (circles, lines, text, one star path). Fonts load from Google Fonts; in a real codebase prefer self-hosting or your stack's font solution.

The included paper text (`reference/Cheng et al. 2015 - Electron pairing without superconductivity.txt`) is the source material that informed this paper's weights and rationale — it should NOT ship to end-users; it's bundled so the developer can sanity-check the rationale copy.

---

## Files

- `Venn Calculator.html` — single-file working prototype. Read end-to-end; the JS section at the bottom contains the diagram math, intersections vocabulary, presets, and rendering logic. The CSS section is the source of truth for tokens and component styling.
- `reference/Cheng et al. 2015 - Electron pairing without superconductivity.txt` — source paper (context only).

---

## Notes for the implementer

- The diagram math is forgiving and well-defined. A correct implementation should match the prototype to within a pixel for any preset.
- The intersection-visibility predicate (`circlesOverlapAtPoint`) is the trick that prevents the diagram from lying. Don't skip it.
- The named vocabulary (the `INTERSECTIONS` array) is what the *researcher* will most want to evolve. Surface it as editable config, not constants buried in code. Each entry: an op list (axes), a label position (x, y in SVG units), a label string, and optional flags `center` and `paper`.
- The original blend-mode approach (`mix-blend-mode: multiply`) renders slightly richer in browsers but has known issues with screenshot/print pipelines. The plain-opacity stacking used here looks nearly identical and is universally robust — keep it.
- For accessibility: each circle and label should have an accessible name (`<title>` inside the `<g>`), and the slider controls should be properly labeled.
- For responsive behavior: this prototype is desktop-only (`grid-template-columns: 1fr 380px`). Below ~960px wide, stack the aside under the stage; below ~640px, collapse the floating Grammar panel into an accordion above the diagram. Mobile is out of scope for v1.
