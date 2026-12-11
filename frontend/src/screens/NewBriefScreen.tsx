import React from 'react';
import { AnalyseForm } from '../components/AnalyseForm';
import { PageHeader } from '../components/Layout';

/** In-app composer (the sidebar's "New brief"). The landing page has its own hero composer. */
export const NewBriefScreen: React.FC = () => (
  <div className="stack-5" style={{ maxWidth: 820 }}>
    <PageHeader title="New brief" subtitle="Paste a client message. BriefReady shows what was said, what is unclear and what is still missing." />
    <div className="card-plain">
      <AnalyseForm />
    </div>
  </div>
);
