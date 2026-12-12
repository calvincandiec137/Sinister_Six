import React from 'react';
import { AnalyseForm } from '../components/AnalyseForm';
import { PageHeader } from '../components/Layout';
import { Badge } from '../components/Badge';
import { LockIcon } from '../components/Icons';

const TWELVE_DECISIONS = [
  'Pages',
  'Features',
  'Content owner',
  'Design & brand',
  'Hosting',
  'Domain',
  'Deadline',
  'Budget',
  'Revision rounds',
  'Acceptance criteria',
  'Maintenance',
  'Approver',
];

/** In-app composer (the sidebar's "New brief") paired with a live pipeline & 12-decision guide. */
export const NewBriefScreen: React.FC = () => (
  <div className="stack-5">
    <PageHeader
      eyebrow="Workspace · Intake"
      title="New brief"
      subtitle="Choose a synced Gmail message or paste a client request. BriefReady shows what was said, what is unclear, and what is still missing."
    />

    <div className="new-brief-layout">
      <div className="card-plain">
        <AnalyseForm showGmailMessages />
      </div>

      <aside className="stack-4" aria-label="How analysis works">
        <div className="inspector-card">
          <div className="row-between">
            <span className="section-label">Analysis Pipeline</span>
            <Badge tone="violet"><LockIcon size={11} /> Zero auto-send</Badge>
          </div>
          <ol className="mini-step-list">
            <li>
              <span className="number-square">01</span>
              <div>
                <strong>Privacy Shield</strong>
                <span className="subtle">Names, emails, phone numbers & links are masked before AI sees the text.</span>
              </div>
            </li>
            <li>
              <span className="number-square">02</span>
              <div>
                <strong>Evidence Lock</strong>
                <span className="subtle">Every extracted value must match an exact word-for-word quote. Vague terms stay Unclear.</span>
              </div>
            </li>
            <li>
              <span className="number-square">03</span>
              <div>
                <strong>Readiness & Questions</strong>
                <span className="subtle">Missing blockers generate up to 5 clear questions for your approval.</span>
              </div>
            </li>
          </ol>
        </div>

        <div className="inspector-card">
          <div className="row-between">
            <span className="section-label">12 Canonical Decisions</span>
            <span className="subtle">Code decides status</span>
          </div>
          <div className="decisions-chip-grid">
            {TWELVE_DECISIONS.map((item) => (
              <span key={item} className="decision-chip">{item}</span>
            ))}
          </div>
        </div>
      </aside>
    </div>
  </div>
);
