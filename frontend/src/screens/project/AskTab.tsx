import React from 'react';
import { DraftPanel } from './DraftsTab';
import { QuestionsPanel } from './QuestionsTab';

/** Ask client = questions (left) + message composer, preview and approval (right). */
export const AskTab: React.FC = () => (
  <div className="ask-layout">
    <section aria-label="Questions" className="br-card stack-3">
      <QuestionsPanel />
    </section>
    <section aria-label="Message" className="br-card stack-4" id="composer">
      <DraftPanel />
    </section>
  </div>
);
