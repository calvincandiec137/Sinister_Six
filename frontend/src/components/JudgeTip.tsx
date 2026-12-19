import React from 'react';
import { useDemo } from '../store/demoStore';
import { getDict, type Dict } from '../i18n/translations';

export type TipKey =
  | 'tip_review'
  | 'tip_ask'
  | 'tip_replies'
  | 'tip_scope'
  | 'tip_brief'
  | 'tip_proposal'
  | 'tip_invoice'
  | 'tip_history'
  | 'tip_newBrief'
  | 'tip_dashboard'
  | 'tip_inbox'
  | 'tip_clients'
  | 'tip_policy'
  | 'tip_security';

export const JudgeTip: React.FC<{ tipKey: TipKey }> = ({ tipKey }) => {
  const { lang } = useDemo();
  const dict: Dict = getDict(lang);

  return (
    <aside className="judge-tip" aria-label={dict.tipTitle}>
      <span className="judge-tip-icon" aria-hidden="true">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18h6" />
          <path d="M10 22h4" />
          <path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14" />
        </svg>
      </span>
      <p className="judge-tip-text">
        <strong>{dict.tipTitle}:</strong> {dict[tipKey]}
      </p>
    </aside>
  );
};
