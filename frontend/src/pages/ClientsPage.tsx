import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckIcon, MissingIcon, WarnIcon } from '../components/Icons';
import { AccountShell } from '../components/Layout';
import { Drawer, EmptyState, KpiCard, ReadinessBar, StatusBadge } from '../components/ui';
import type { ClientRecord } from '../data/johnDoeData';
import { useApp } from '../store/appStore';

export const ClientsPage: React.FC = () => {
  const { workspace, setActiveClientId } = useApp();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'delivered' | 'lost'>('all');
  const [sortBy, setSortBy] = useState<'contact' | 'name' | 'readiness'>('contact');
  const [drawerClient, setDrawerClient] = useState<ClientRecord | null>(null);

  if (workspace.clients.length === 0) {
    return (
      <AccountShell title="Clients">
        <EmptyState
          icon={<MissingIcon size={22} />}
          text="No clients yet. Analyse a client message to add your first client."
          actionLabel="Analyse a message"
          onAction={() => navigate('/')}
        />
      </AccountShell>
    );
  }

  const total = workspace.clients.length;
  const activeCount = workspace.clients.filter((c) => c.lifecycle === 'active').length;
  const needInfoCount = workspace.clients.filter((c) => (c.readinessConfirmed ?? 0) < 10).length;
  const readyCount = workspace.clients.filter((c) => (c.readinessConfirmed ?? 0) >= 10).length;

  const filtered = workspace.clients
    .filter((c) => {
      if (filter !== 'all' && c.lifecycle !== filter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!c.name.toLowerCase().includes(q) && !c.business.toLowerCase().includes(q) && !c.projectName.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'readiness') return (b.readinessConfirmed ?? -1) - (a.readinessConfirmed ?? -1);
      return b.lastContactIso.localeCompare(a.lastContactIso);
    });

  const handleNextAction = (c: ClientRecord) => {
    setActiveClientId(c.id);
    if (c.statusKind === 'new') navigate(`/inbox?client=${c.id}`);
    else if (c.workspace) navigate(`/project/${c.id}/review`);
    else navigate(`/inbox?client=${c.id}`);
  };

  return (
    <AccountShell title="Clients">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="grid-4">
          <KpiCard label="Total" value={total} topColor="navy" />
          <KpiCard label="Active" value={activeCount} topColor="teal" />
          <KpiCard label="Need info" value={needInfoCount} topColor="warn" icon={<WarnIcon size={18} color="var(--warn)" />} />
          <KpiCard label="Ready" value={readyCount} topColor="ok" icon={<CheckIcon size={18} color="var(--ok)" />} />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <input
              className="input"
              style={{ width: 220 }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              aria-label="Search clients"
            />
            {(['all', 'active', 'delivered', 'lost'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`btn btn--sm ${filter === f ? 'btn--dark' : 'btn--outline'}`}
                onClick={() => setFilter(f)}
              >
                {f === 'all' ? 'All' : f.charAt(0).toUpperCase() + f.slice(1)}
              </button>
            ))}
          </div>

          <select
            className="select"
            style={{ width: 200 }}
            aria-label="Sort clients"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'contact' | 'name' | 'readiness')}
          >
            <option value="contact">Sort: Last contact</option>
            <option value="name">Sort: Name</option>
            <option value="readiness">Sort: Readiness</option>
          </select>
        </div>

        {/* Desktop table */}
        <div className="card clients-table-wrap" style={{ padding: 0, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 16 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', background: 'var(--subtle)' }}>
                <th style={{ padding: '12px 14px' }}>
                  <button type="button" className="t-micro" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }} onClick={() => setSortBy('name')}>Client</button>
                </th>
                <th className="t-micro" style={{ padding: '12px 14px' }}>Business</th>
                <th className="t-micro" style={{ padding: '12px 14px' }}>Project</th>
                <th style={{ padding: '12px 14px' }}>
                  <button type="button" className="t-micro" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }} onClick={() => setSortBy('readiness')}>Readiness</button>
                </th>
                <th className="t-micro" style={{ padding: '12px 14px' }}>Next action</th>
                <th style={{ padding: '12px 14px' }}>
                  <button type="button" className="t-micro" style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }} onClick={() => setSortBy('contact')}>Contact</button>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setDrawerClient(c)}
                  style={{ borderBottom: '1px solid var(--border)', cursor: 'pointer' }}
                >
                  <td style={{ padding: '12px 14px', fontWeight: 700 }}>{c.name}</td>
                  <td style={{ padding: '12px 14px' }}>{c.business}</td>
                  <td style={{ padding: '12px 14px' }}>{c.projectName}</td>
                  <td style={{ padding: '12px 14px', minWidth: 160 }}>
                    {c.readinessConfirmed === null ? (
                      <StatusBadge kind="new" label="Not analysed" />
                    ) : (
                      <ReadinessBar confirmed={c.readinessConfirmed} total={12} />
                    )}
                  </td>
                  <td style={{ padding: '12px 14px' }}>{c.nextAction}</td>
                  <td style={{ padding: '12px 14px' }} className="t-meta">{c.lastContact}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile cards */}
        <div className="clients-cards-wrap" style={{ display: 'none', flexDirection: 'column', gap: 12 }}>
          {filtered.map((c) => (
            <button
              key={c.id}
              type="button"
              className="card"
              onClick={() => setDrawerClient(c)}
              style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 8, cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{c.name}</strong>
                <StatusBadge kind={c.statusKind} label={c.statusText} />
              </div>
              <div className="t-meta">{c.business} · {c.projectName}</div>
              {c.readinessConfirmed !== null && <ReadinessBar confirmed={c.readinessConfirmed} total={12} />}
              <div className="t-secondary">Next: {c.nextAction}</div>
            </button>
          ))}
        </div>
      </div>

      <Drawer open={Boolean(drawerClient)} title={drawerClient?.name || 'Client'} onClose={() => setDrawerClient(null)}>
        {drawerClient && (
          <>
            <div>
              <div className="t-micro">Business</div>
              <div className="t-body">{drawerClient.business}</div>
            </div>
            <div>
              <div className="t-micro">Project</div>
              <div className="t-body">{drawerClient.projectName} ({drawerClient.channel === 'gmail' ? 'Gmail' : 'WhatsApp'})</div>
            </div>
            <div>
              <div className="t-micro" style={{ marginBottom: 6 }}>Readiness</div>
              {drawerClient.readinessConfirmed === null ? (
                <StatusBadge kind="new" label="Not analysed" />
              ) : (
                <ReadinessBar confirmed={drawerClient.readinessConfirmed} total={12} />
              )}
            </div>
            <div>
              <div className="t-micro" style={{ marginBottom: 6 }}>Message history</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {drawerClient.messages.map((m) => (
                  <div key={m.id} style={{ background: 'var(--subtle)', border: '1px solid var(--border)', padding: 10 }}>
                    <div className="t-meta">{m.sender === 'you' ? 'You' : drawerClient.name} · {m.time}</div>
                    <div>{m.text}</div>
                  </div>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="btn btn--main"
              onClick={() => {
                const target = drawerClient;
                setDrawerClient(null);
                handleNextAction(target);
              }}
            >
              {drawerClient.nextAction} →
            </button>
          </>
        )}
      </Drawer>

      <style>{`
        @media (max-width: 767px) {
          .clients-table-wrap { display: none !important; }
          .clients-cards-wrap { display: flex !important; }
        }
      `}</style>
    </AccountShell>
  );
};
