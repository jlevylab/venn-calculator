import { useMemo } from 'react';
import type { Keyword, Weights } from '../types';
import {
  W,
  H,
  CX,
  CY,
  BASE_R,
  anchorsFor,
  radiusFor,
  labelPosFor,
  centroid,
} from './geometry';

const READOUT_OFFSET = 14;

interface Props {
  keywords: Keyword[];
  weights: Weights;
  showAnchors: boolean;
  showCentroid: boolean;
}

export function VennDiagram({ keywords, weights, showAnchors, showCentroid }: Props) {
  const anchors = useMemo(() => anchorsFor(keywords.length), [keywords.length]);
  const c = useMemo(() => centroid(keywords, weights, anchors), [keywords, weights, anchors]);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid meet"
      style={{ width: '100%', height: '100%' }}
    >
      {/* Crosshair guides */}
      <line
        x1={180}
        y1={CY}
        x2={720}
        y2={CY}
        stroke="var(--rule)"
        strokeDasharray="3 4"
        opacity={0.3}
      />
      <line
        x1={CX}
        y1={60}
        x2={CX}
        y2={580}
        stroke="var(--rule)"
        strokeDasharray="3 4"
        opacity={0.3}
      />

      {/* Anchor outlines (toggleable) */}
      {showAnchors &&
        anchors.map((a, i) => (
          <circle
            key={`anchor-${i}`}
            cx={a.x}
            cy={a.y}
            r={BASE_R}
            fill="none"
            stroke={keywords[i].color}
            strokeDasharray="4 5"
            strokeWidth={1}
            opacity={0.5}
          />
        ))}

      {/* Translucent axis circles */}
      {anchors.map((a, i) => {
        const k = keywords[i];
        const w = weights[k.key] ?? 0;
        const r = radiusFor(w);
        return (
          <circle
            key={`circle-${k.key}`}
            cx={a.x}
            cy={a.y}
            r={r}
            fill={k.color}
            fillOpacity={0.55}
            style={{ transition: 'r 600ms cubic-bezier(0.4, 0, 0.2, 1)' }}
          >
            <title>
              {k.name}: w = {w.toFixed(2)}
            </title>
          </circle>
        );
      })}

      {/* Axis labels */}
      {anchors.map((a, i) => {
        const k = keywords[i];
        const w = weights[k.key] ?? 0;
        const pos = labelPosFor(a, keywords.length);
        // For top-edge labels the weight readout sits below the name; for
        // bottom-edge labels it sits above, so it never collides with circles.
        const isBottom = pos.y > CY;
        const readoutY = isBottom ? pos.y - READOUT_OFFSET : pos.y + READOUT_OFFSET;
        return (
          <g key={`label-${k.key}`}>
            <text
              x={pos.x}
              y={pos.y}
              fill={k.color}
              fontFamily="Newsreader, serif"
              fontWeight={600}
              fontSize={19}
              textAnchor={pos.align}
            >
              {k.name}
            </text>
            <text
              x={pos.x}
              y={readoutY}
              fill="var(--ink-faint)"
              fontFamily="JetBrains Mono, monospace"
              fontSize={10}
              textAnchor={pos.align}
            >
              w = {w.toFixed(2)}
            </text>
          </g>
        );
      })}

      {/* Centroid marker */}
      {showCentroid && c.weight > 0.1 && (
        <g transform={`translate(${c.x}, ${c.y})`}>
          <path
            d="M 0,-9 L 2.6,-2.8 L 9,-2.8 L 3.8,1 L 5.6,7.4 L 0,3.6 L -5.6,7.4 L -3.8,1 L -9,-2.8 L -2.6,-2.8 Z"
            fill="var(--ink)"
          />
          <text
            x={0}
            y={22}
            fill="var(--ink-mid)"
            fontFamily="Newsreader, serif"
            fontStyle="italic"
            fontSize={11}
            textAnchor="middle"
          >
            centroid
          </text>
        </g>
      )}
    </svg>
  );
}
