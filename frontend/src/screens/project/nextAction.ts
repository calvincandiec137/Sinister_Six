import type { Workspace } from '../../types/api';
import type { TabId } from './context';

export interface NextAction {
  label: string;
  /** Tab to open, or 'retry' for a failed analysis. */
  target: TabId | 'retry';
  hint: string;
}

/** The single contextual primary action for a project. Pure; uses only Workspace fields. */
export function nextAction(ws: Workspace): NextAction {
  if (ws.analysis.status === 'failed') {
    return { label: 'Retry analysis', target: 'retry', hint: 'The message is saved; no decisions were created.' };
  }
  const pending = ws.proposals.filter((p) => p.state === 'pending').length;
  if (pending > 0) {
    return { label: `Review reply (${pending})`, target: 'replies', hint: 'The client answered. Nothing changes until you apply it.' };
  }
  const latest = ws.approvals[0]; // server returns newest first
  if (latest?.status === 'pending') {
    return { label: 'Review approval', target: 'ask', hint: 'A message is waiting for your approval.' };
  }
  if (latest?.status === 'approved') {
    return latest.channel === 'gmail'
      ? { label: 'Send approved email', target: 'ask', hint: 'Review the recipient and send it through Gmail.' }
      : { label: 'Copy and mark sent', target: 'ask', hint: 'Approved. Send it yourself, then mark it as sent.' };
  }
  const round = ws.question_round;
  if (round?.status === 'draft' && round.questions.some((q) => q.selected) && !ws.readiness.ready_to_build) {
    return { label: 'Ask the client', target: 'ask', hint: 'Questions are ready to draft into a message.' };
  }
  if (round?.status === 'sent') {
    return { label: 'Add client reply', target: 'replies', hint: 'Questions were sent. Paste the reply when it arrives.' };
  }
  return { label: 'Check a new client message', target: 'scope', hint: 'Catch scope changes against the confirmed brief.' };
}
