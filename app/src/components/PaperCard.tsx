import type { PaperState } from '../types';

interface Props {
  paper: PaperState | null;
  tldr: string;
}

export function PaperCard({ paper, tldr }: Props) {
  if (!paper) {
    return (
      <div className="paper-card empty">
        <div className="paper-empty-prompt">
          Paste a DOI or drop a PDF above to score a paper.
        </div>
      </div>
    );
  }

  return (
    <div className="paper-card">
      <div className="paper-title">{paper.title || '(untitled)'}</div>
      {paper.authors && <div className="paper-authors">{paper.authors}</div>}
      {paper.ref && <div className="paper-ref mono small">{paper.ref}</div>}
      {tldr && <div className="paper-tldr">{tldr}</div>}
    </div>
  );
}
