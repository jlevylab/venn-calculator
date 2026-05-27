interface Props {
  showAnchors: boolean;
  showCentroid: boolean;
  onToggleAnchors: (v: boolean) => void;
  onToggleCentroid: (v: boolean) => void;
}

export function Tweaks({
  showAnchors,
  showCentroid,
  onToggleAnchors,
  onToggleCentroid,
}: Props) {
  return (
    <div className="tweaks">
      <div className="section-header">
        <span>DIAGRAM TWEAKS</span>
      </div>
      <label className="tweak-row">
        <input
          type="checkbox"
          checked={showAnchors}
          onChange={(e) => onToggleAnchors(e.target.checked)}
        />
        <span>show full-weight outlines</span>
      </label>
      <label className="tweak-row">
        <input
          type="checkbox"
          checked={showCentroid}
          onChange={(e) => onToggleCentroid(e.target.checked)}
        />
        <span>show ★ centroid marker</span>
      </label>
    </div>
  );
}
