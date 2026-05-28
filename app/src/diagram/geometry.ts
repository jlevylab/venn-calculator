import type { Keyword, Weights } from '../types';

export const W = 900;
export const H = 640;
export const CX = 450;
export const CY = 320;
// BASE_R chosen so a fully-weighted circle never crosses the axis-label band
// at the top/bottom edges of the SVG.
export const BASE_R = 145;
export const MIN_R = 28;

// Anchor offset from center
const D4 = 108; // 4-axis square layout
const D3 = 110; // 3-axis equilateral-triangle layout

export interface AnchorLayout {
  x: number;
  y: number;
  // Direction (unit vector) from center toward the anchor — used to place the
  // axis label outside the diagram.
  dirX: number;
  dirY: number;
}

export function anchorsFor(n: number): AnchorLayout[] {
  if (n === 4) {
    return [
      { x: CX - D4, y: CY - D4, dirX: -1, dirY: -1 },
      { x: CX + D4, y: CY - D4, dirX: 1, dirY: -1 },
      { x: CX - D4, y: CY + D4, dirX: -1, dirY: 1 },
      { x: CX + D4, y: CY + D4, dirX: 1, dirY: 1 },
    ];
  }
  if (n === 3) {
    // Equilateral triangle around the center: angles -90°, 30°, 150°
    // (top, bottom-right, bottom-left)
    const angles = [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6];
    return angles.map((a) => ({
      x: CX + D3 * Math.cos(a),
      y: CY + D3 * Math.sin(a),
      dirX: Math.cos(a),
      dirY: Math.sin(a),
    }));
  }
  throw new Error(`Unsupported axis count: ${n}`);
}

export function radiusFor(weight: number): number {
  return Math.max(MIN_R, BASE_R * weight);
}

export interface LabelPos {
  x: number;
  y: number;
  align: 'start' | 'middle' | 'end';
}

// Place axis labels at the top/bottom edge of the SVG, anchored at each
// circle's x but growing OUTWARD from the diagram center. That way long
// axis names (e.g. "Multiscale Structure-Property") can extend left/right
// without crashing into the opposite-side label.
export function labelPosFor(anchor: AnchorLayout, _n: number): LabelPos {
  const TOP_Y = 26;
  const BOT_Y = H - 16;
  const y = anchor.y < CY ? TOP_Y : BOT_Y;

  // Pure-center anchor (top of the 3-axis triangle) stays centered.
  if (Math.abs(anchor.x - CX) < 5) {
    return { x: anchor.x, y, align: 'middle' };
  }
  // Right of center → text-anchor=start (text grows rightward).
  // Left  of center → text-anchor=end   (text grows leftward).
  return {
    x: anchor.x,
    y,
    align: anchor.x > CX ? 'start' : 'end',
  };
}

export function centroid(
  keywords: Keyword[],
  weights: Weights,
  anchors: AnchorLayout[]
): { x: number; y: number; weight: number } {
  let sx = 0;
  let sy = 0;
  let sw = 0;
  for (let i = 0; i < keywords.length; i++) {
    const w = weights[keywords[i].key] ?? 0;
    sx += anchors[i].x * w;
    sy += anchors[i].y * w;
    sw += w;
  }
  if (sw === 0) return { x: CX, y: CY, weight: 0 };
  return { x: sx / sw, y: sy / sw, weight: sw };
}

export function fingerprint(keywords: Keyword[], weights: Weights): string {
  const sorted = [...keywords].sort(
    (a, b) => (weights[b.key] ?? 0) - (weights[a.key] ?? 0)
  );
  const major = sorted
    .filter((k) => (weights[k.key] ?? 0) >= 0.5)
    .map((k) => k.name[0]?.toUpperCase() ?? '?')
    .join('·');
  const minor = sorted
    .filter((k) => (weights[k.key] ?? 0) < 0.5)
    .map((k) => k.name[0]?.toUpperCase() ?? '?')
    .join('·');
  if (!major && !minor) return '—';
  if (!minor) return major;
  if (!major) return `› ${minor}`;
  return `${major} › ${minor}`;
}
