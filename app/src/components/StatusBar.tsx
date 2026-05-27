import type { ScoringStatus } from '../types';

interface Props {
  status: ScoringStatus;
}

export function StatusBar({ status }: Props) {
  if (status.phase === 'idle') return null;
  const cls =
    status.phase === 'error' ? 'status-bar error' : status.phase === 'done' ? 'status-bar done' : 'status-bar';
  let msg = '';
  if (status.phase === 'done') msg = status.refined ? 'refined' : 'quick pass complete';
  else if ('message' in status) msg = status.message;

  return (
    <div className={cls}>
      <span className="status-dot" />
      <span>{msg}</span>
    </div>
  );
}
