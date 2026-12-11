import React from 'react';
import type { Dashboard } from '../types/api';

/* Portfolio analysis built only from GET /api/dashboard aggregates (no invented per-decision data).
   Counts include checklist items, as the dashboard payload does. */

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : 0);

export const DashboardAnalytics: React.FC<{ data: Dashboard; needsYou: number }> = ({ data, needsYou }) => {
  const ps = data.projects;
  if (!ps.length) return null;
  const sum = ps.reduce((a, p) => ({
    confirmed: a.confirmed + p.counts.confirmed,
    unclear: a.unclear + p.counts.unclear,
    missing: a.missing + p.counts.missing,
  }), { confirmed: 0, unclear: 0, missing: 0 });
  const open = sum.confirmed + sum.unclear + sum.missing;
  const readyQuote = ps.filter((p) => p.ready_to_quote).length;
  const readyBuild = ps.filter((p) => p.ready_to_build).length;
  const ranked = [...ps].map((p) => {
    const total = p.counts.confirmed + p.counts.unclear + p.counts.missing;
    return { p, total, share: pct(p.counts.confirmed, total) };
  }).sort((a, b) => b.share - a.share);

  const kpis = [
    { label: 'Projects', value: String(ps.length), note: `${ps.filter((p) => p.analysis_mode === 'ai').length} analysed with AI` },
    { label: 'Ready to quote', value: `${readyQuote}/${ps.length}`, note: `${readyBuild} ready to build` },
    { label: 'Clarity', value: `${pct(sum.confirmed, open)}%`, note: `${sum.confirmed} of ${open} items confirmed` },
    { label: 'Needs you', value: String(needsYou), note: 'replies, approvals, scope' },
  ];

  return (
    <section className="analytics" aria-labelledby="analytics-h">
      <div className="row-between">
        <h2 id="analytics-h">Analysis</h2>
        <span className="subtle">Across all projects · includes checklist items</span>
      </div>
      <div className="kpi-row">
        {kpis.map((k) => (
          <div key={k.label} className="kpi">
            <span className="kpi-label">{k.label}</span>
            <span className="kpi-value">{k.value}</span>
            <span className="subtle">{k.note}</span>
          </div>
        ))}
      </div>
      <div className="analytics-grid">
        <div className="analytics-card">
          <span className="kpi-label">Where every item stands</span>
          <div className="stack-bar" role="img"
            aria-label={`${sum.confirmed} confirmed, ${sum.unclear} unclear, ${sum.missing} missing`}>
            {sum.confirmed > 0 && <span className="sb-confirmed" style={{ flexGrow: sum.confirmed }} />}
            {sum.unclear > 0 && <span className="sb-unclear" style={{ flexGrow: sum.unclear }} />}
            {sum.missing > 0 && <span className="sb-missing" style={{ flexGrow: sum.missing }} />}
          </div>
          <ul className="legend">
            <li><span className="pill-shape ps-confirmed" aria-hidden="true" />Confirmed <strong>{sum.confirmed}</strong></li>
            <li><span className="pill-shape ps-unclear" aria-hidden="true" />Unclear <strong>{sum.unclear}</strong></li>
            <li><span className="pill-shape ps-missing" aria-hidden="true" />Missing <strong>{sum.missing}</strong></li>
          </ul>
        </div>
        <div className="analytics-card">
          <span className="kpi-label">Confirmed share by project</span>
          <ul className="rank-list">
            {ranked.map(({ p, share, total }) => (
              <li key={p.id}>
                <span className="truncate" title={p.name}>{p.client_name || p.name}</span>
                <span className="rank-track" aria-hidden="true"><span style={{ transform: `scaleX(${share / 100})` }} /></span>
                <span className="mono" aria-label={`${share}% of ${total} items confirmed`}>{share}%</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
};
