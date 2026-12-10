import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { BriefVersion, ClientStatus } from '../types/ui';
import { useDemo } from '../store/demoStore';
import { STRINGS } from '../copy/strings';
import { maskText } from '../shield/mask';
import { Badge, StatusBadge } from '../components/Badge';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Input, Textarea } from '../components/Field';
import { ConfirmModal } from '../components/Modal';
import { Table } from '../components/Table';
import { Tabs } from '../components/Tabs';

export const ClientsScreen: React.FC = () => {
  const { clientId } = useParams<{ clientId?: string }>();
  const navigate = useNavigate();
  const { state, dispatch, showToast } = useDemo();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ClientStatus>('All');
  const [detailTab, setDetailTab] = useState<'overview' | 'briefs' | 'messages' | 'notes'>('overview');
  const [showContact, setShowContact] = useState(false);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const selectedClient = clientId ? state.clients.find((c) => c.id === clientId) : undefined;

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.clients.filter((c) => {
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.business.toLowerCase().includes(q);
    });
  }, [state.clients, search, statusFilter]);

  if (clientId && !selectedClient) {
    return (
      <div className="stack-4">
        <h1>{STRINGS.clients.title}</h1>
        <EmptyState
          title="Client not found"
          body="This client may have been deleted."
          action={<Button onClick={() => navigate('/clients')}>Back to Clients</Button>}
        />
      </div>
    );
  }

  if (selectedClient) {
    const activeBrief = selectedClient.briefId ? state.briefs[selectedClient.briefId] : undefined;
    const thread = state.threads.find((t) => t.clientId === selectedClient.id);
    const v1Date = selectedClient.versions[0]?.date ?? selectedClient.lastContact;
    const pastMessages = thread
      ? thread.messages
      : [
          {
            id: 'pm_1',
            sender: 'in' as const,
            time: v1Date,
            text: `Hi, I need a website for my ${selectedClient.business}.`,
          },
          {
            id: 'pm_2',
            sender: 'out' as const,
            time: v1Date,
            text: 'Thank you! I will review your answers and get back to you.',
          },
        ];

    const rawContact = [selectedClient.contactEmail, selectedClient.contactPhone]
      .filter(Boolean)
      .join(' · ');
    const maskedContact = maskText(rawContact, { email: true, phone: true, link: true, handle: true }).masked;

    const viewedVersion: BriefVersion | undefined = selectedClient.versions.find(
      (v) => v.id === selectedVersionId
    );

    const vA = selectedClient.versions[0];
    const vB = selectedClient.versions[1];

    return (
      <div className="stack-5">
        <div className="row-between">
          <div className="stack-1">
            <h1>
              {selectedClient.name} ({selectedClient.business})
            </h1>
            <div className="row">
              <Badge
                tone={
                  selectedClient.status === 'Delivered'
                    ? 'confirmed'
                    : selectedClient.status === 'Active'
                    ? 'violet'
                    : 'missing'
                }
              >
                {selectedClient.status}
              </Badge>
              <span className="muted">Last contact: {selectedClient.lastContact}</span>
            </div>
          </div>
          <div className="row">
            <Button onClick={() => navigate('/clients')}>All clients</Button>
            <Button
              variant="primary"
              onClick={() => {
                dispatch({
                  type: 'SET_PASTE_PREFILL',
                  text: `Hi, I need a website for my ${selectedClient.business}.`,
                });
                showToast('Copied business name');
                navigate('/');
              }}
            >
              Use as starting point
            </Button>
          </div>
        </div>

        <Tabs
          ariaLabel="Client details"
          activeId={detailTab}
          onChange={(id) => setDetailTab(id as 'overview' | 'briefs' | 'messages' | 'notes')}
          items={[
            { id: 'overview', label: 'Overview' },
            { id: 'briefs', label: 'Briefs' },
            { id: 'messages', label: 'Messages' },
            { id: 'notes', label: 'Notes' },
          ]}
        />

        {detailTab === 'overview' && (
          <Card className="stack-4">
            <div className="stack-2">
              <p>
                <strong>Project:</strong> {selectedClient.project}
              </p>
              <div className="row">
                <span>
                  <strong>Contact:</strong> {showContact ? rawContact : maskedContact}
                </span>
                <Button size="sm" onClick={() => setShowContact((v) => !v)}>
                  {showContact ? 'Hide' : 'Show'}
                </Button>
              </div>
            </div>

            <div>
              <Button variant="danger" onClick={() => setDeleteModalOpen(true)}>
                Delete client
              </Button>
            </div>
          </Card>
        )}

        {detailTab === 'briefs' && (
          <div className="stack-4">
            {activeBrief && (
              <Card compact className="row-between">
                <div>
                  <strong>Open brief:</strong> {activeBrief.statusLabel} (
                  {activeBrief.analysis.readiness.counts.confirmed}/
                  {activeBrief.analysis.readiness.counts.unclear}/
                  {activeBrief.analysis.readiness.counts.missing})
                </div>
                <Button variant="primary" onClick={() => navigate(`/review/${activeBrief.id}`)}>
                  Open in Review
                </Button>
              </Card>
            )}

            {selectedClient.versions.length > 0 && (
              <Card className="stack-4">
                <div className="row-between">
                  <h2>Brief versions</h2>
                  {selectedClient.versions.length >= 2 && (
                    <Button size="sm" onClick={() => setCompareOpen((v) => !v)}>
                      {compareOpen ? 'Hide compare' : 'Compare'}
                    </Button>
                  )}
                </div>

                <Table headers={['Version', 'Date', 'Counts (C/U/M)', 'Readiness', 'Action']}>
                  {selectedClient.versions.map((ver) => (
                    <tr key={ver.id}>
                      <td data-label="Version">{ver.label}</td>
                      <td data-label="Date">{ver.date}</td>
                      <td data-label="Counts (C/U/M)">
                        {ver.counts.confirmed}/{ver.counts.unclear}/{ver.counts.missing}
                      </td>
                      <td data-label="Readiness">
                        {ver.readiness.ready_to_build
                          ? 'Ready to build'
                          : ver.readiness.ready_to_quote
                          ? 'Ready to quote'
                          : 'Needs info'}
                      </td>
                      <td data-label="Action">
                        <Button size="sm" onClick={() => setSelectedVersionId(ver.id)}>
                          View
                        </Button>
                      </td>
                    </tr>
                  ))}
                </Table>

                {compareOpen && vA && vB && (
                  <div className="stack-3">
                    <h3>
                      Compare {vA.label} vs {vB.label}
                    </h3>
                    <Table headers={['Decision', vA.label, vB.label]}>
                      {vA.decisions.map((dA, idx) => {
                        const dB = vB.decisions[idx];
                        const changed = dA.status !== dB.status || dA.quote !== dB.quote;
                        return (
                          <tr
                            key={dA.id}
                            style={changed ? { outline: '3px solid var(--violet)' } : undefined}
                          >
                            <td data-label="Decision">
                              <strong>{dA.label}</strong>
                            </td>
                            <td data-label={vA.label}>
                              <StatusBadge status={dA.status} />{' '}
                              <span className="mono">{dA.quote ?? 'To be confirmed'}</span>
                            </td>
                            <td data-label={vB.label}>
                              <StatusBadge status={dB.status} />{' '}
                              <span className="mono">{dB.quote ?? 'To be confirmed'}</span>
                            </td>
                          </tr>
                        );
                      })}
                    </Table>
                  </div>
                )}

                {viewedVersion && (
                  <div className="stack-3">
                    <h3>
                      {viewedVersion.label} ({viewedVersion.date})
                    </h3>
                    <Table headers={['Decision', 'Status', 'Value']}>
                      {viewedVersion.decisions.map((d) => (
                        <tr key={d.id}>
                          <td data-label="Decision">{d.label}</td>
                          <td data-label="Status">
                            <StatusBadge status={d.status} />
                          </td>
                          <td data-label="Value">
                            <span className={d.quote ? 'mono' : 'muted'}>
                              {d.quote ?? 'To be confirmed'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </Table>
                  </div>
                )}
              </Card>
            )}

            {!activeBrief && selectedClient.versions.length === 0 && (
              <EmptyState
                title="No briefs yet"
                body="Analyse a message from this client to create a brief."
              />
            )}
          </div>
        )}

        {detailTab === 'messages' && (
          <Card className="stack-3">
            <h2>Messages</h2>
            {pastMessages.map((m) => (
              <div
                key={m.id}
                style={{
                  border: '2px solid var(--line)',
                  padding: '12px',
                  background: m.sender === 'in' ? 'var(--bg)' : 'var(--surface)',
                }}
              >
                <div className="row-between" style={{ marginBottom: 4 }}>
                  <strong>{m.sender === 'in' ? selectedClient.name : 'You'}</strong>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {m.time}
                  </span>
                </div>
                <p>{m.text}</p>
              </div>
            ))}
          </Card>
        )}

        {detailTab === 'notes' && (
          <Card className="stack-3">
            <Textarea
              id="client-notes"
              label="Notes"
              value={selectedClient.notes}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_CLIENT_NOTES',
                  clientId: selectedClient.id,
                  notes: e.target.value,
                })
              }
            />
          </Card>
        )}

        <ConfirmModal
          open={deleteModalOpen}
          title={`Delete ${selectedClient.name}?`}
          message="This removes the client from the demo list."
          confirmLabel="Delete client"
          danger={true}
          onConfirm={() => {
            dispatch({ type: 'DELETE_CLIENT', clientId: selectedClient.id });
            setDeleteModalOpen(false);
            showToast('Deleted client');
            navigate('/clients');
          }}
          onCancel={() => setDeleteModalOpen(false)}
        />
      </div>
    );
  }

  return (
    <div className="stack-5">
      <header className="stack-2">
        <h1>{STRINGS.clients.title}</h1>
        <p className="muted">{STRINGS.clients.subtitle}</p>
      </header>

      <div className="row-between">
        <div style={{ flex: '1 1 260px', maxWidth: 400 }}>
          <Input
            id="clients-search"
            label="Search clients"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or business..."
          />
        </div>
        <div className="row" role="group" aria-label="Filter by status">
          {(['All', 'Active', 'Delivered', 'Lost'] as const).map((st) => (
            <Button
              key={st}
              size="sm"
              variant={statusFilter === st ? 'primary' : 'secondary'}
              onClick={() => setStatusFilter(st)}
            >
              {st}
            </Button>
          ))}
        </div>
      </div>

      {filteredClients.length === 0 ? (
        <EmptyState
          title="No clients found"
          body="No clients match your search or status filter."
          action={
            <Button
              onClick={() => {
                setSearch('');
                setStatusFilter('All');
              }}
            >
              Clear search
            </Button>
          }
        />
      ) : (
        <Table headers={['Client', 'Business', 'Projects', 'Last contact', 'Latest readiness', 'Action']}>
          {filteredClients.map((c) => {
            const openBrief = c.briefId ? state.briefs[c.briefId] : undefined;
            const latestVer = c.versions[c.versions.length - 1];
            const readinessLabel = openBrief
              ? openBrief.analysis.readiness.ready_to_quote
                ? 'Ready to quote'
                : 'Needs info'
              : latestVer
              ? latestVer.readiness.ready_to_build
                ? 'Ready to build'
                : latestVer.readiness.ready_to_quote
                ? 'Ready to quote'
                : 'Needs info'
              : 'Not analysed';

            return (
              <tr key={c.id}>
                <td data-label="Client">
                  <strong>{c.name}</strong>
                </td>
                <td data-label="Business">{c.business}</td>
                <td data-label="Projects">{c.project}</td>
                <td data-label="Last contact">{c.lastContact}</td>
                <td data-label="Latest readiness">{readinessLabel}</td>
                <td data-label="Action">
                  <Button size="sm" onClick={() => navigate(`/clients/${c.id}`)}>
                    Open
                  </Button>
                </td>
              </tr>
            );
          })}
        </Table>
      )}
    </div>
  );
};
