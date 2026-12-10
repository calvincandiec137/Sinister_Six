import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useDemo } from '../store/demoStore';
import { DEMO_CLOCK_DISPLAY, STRINGS } from '../copy/strings';
import { Badge } from './Badge';
import { Banner } from './Banner';
import { Button } from './Button';
import { ConfirmModal, Modal } from './Modal';
import { MoonIcon, SunIcon } from './Icons';
import { ToastRegion } from './Toast';

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { state, dispatch, storageBlocked, theme, setTheme, toasts, showToast } = useDemo();
  const [resetOpen, setResetOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const unreadCount = state.threads.filter((t) => t.unread).length;
  const reviewPath = state.lastBriefId ? `/review/${state.lastBriefId}` : '/review/br_salon';

  const isDark =
    theme === 'dark' ||
    (theme === 'auto' &&
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-color-scheme: dark)').matches);

  const toggleTheme = () => {
    setTheme(isDark ? 'light' : 'dark');
  };

  const handleReset = () => {
    dispatch({ type: 'RESET_DEMO' });
    setResetOpen(false);
    setMoreOpen(false);
    showToast('Demo reset');
    navigate('/');
  };

  const navItems = [
    { to: '/', label: 'Home', end: true },
    { to: reviewPath, label: 'Review', activeMatch: '/review' },
    { to: '/inbox', label: 'Inbox', badge: unreadCount > 0 ? String(unreadCount) : undefined, activeMatch: '/inbox' },
    { to: '/clients', label: 'Clients', activeMatch: '/clients' },
    { to: '/policy', label: 'Policy and guardrails', activeMatch: '/policy' },
    { to: '/security', label: 'Connections and security', activeMatch: '/security' },
  ];

  const isMoreActive = location.pathname.startsWith('/policy') || location.pathname.startsWith('/security');

  return (
    <div className="app-shell">
      <div className="demo-top-strip">{STRINGS.topStrip}</div>

      <div className="app-body">
        <aside className="app-sidebar" aria-label="Primary navigation">
          <div className="stack-4">
            <div className="app-wordmark">{STRINGS.appName}</div>
            <nav className="app-nav">
              {navItems.map((item) => {
                const active = item.end
                  ? location.pathname === '/'
                  : item.activeMatch
                  ? location.pathname.startsWith(item.activeMatch)
                  : false;
                return (
                  <NavLink
                    key={item.label}
                    to={item.to}
                    className={`app-nav-link ${active ? 'active' : ''}`}
                  >
                    <span>{item.label}</span>
                    {item.badge && <Badge tone="violet">{item.badge}</Badge>}
                  </NavLink>
                );
              })}
            </nav>
          </div>

          <div className="stack-2">
            <p className="muted" style={{ fontSize: 12 }}>
              Clock: {DEMO_CLOCK_DISPLAY}
            </p>
            <Button size="sm" onClick={toggleTheme} aria-label="Toggle theme">
              {isDark ? <SunIcon /> : <MoonIcon />}
              <span>{isDark ? 'Light theme' : 'Dark theme'}</span>
            </Button>
            <Button size="sm" onClick={() => setResetOpen(true)}>
              Reset demo
            </Button>
          </div>
        </aside>

        <main className="app-main">
          <div className="app-container stack-5">
            {state.killSwitch && (
              <Banner tone="danger">
                <strong>{STRINGS.killSwitchBanner}</strong>
              </Banner>
            )}
            {storageBlocked && (
              <Banner tone="warning">{STRINGS.storageWarning}</Banner>
            )}
            {children}
          </div>
        </main>
      </div>

      <nav className="app-bottom-bar" aria-label="Mobile navigation">
        <NavLink to="/" className={`app-bottom-item ${location.pathname === '/' ? 'active' : ''}`}>
          Home
        </NavLink>
        <NavLink
          to={reviewPath}
          className={`app-bottom-item ${location.pathname.startsWith('/review') ? 'active' : ''}`}
        >
          Review
        </NavLink>
        <NavLink
          to="/inbox"
          className={`app-bottom-item ${location.pathname.startsWith('/inbox') ? 'active' : ''}`}
        >
          Inbox{unreadCount > 0 ? ` (${unreadCount})` : ''}
        </NavLink>
        <NavLink
          to="/clients"
          className={`app-bottom-item ${location.pathname.startsWith('/clients') ? 'active' : ''}`}
        >
          Clients
        </NavLink>
        <button
          type="button"
          className={`app-bottom-item ${isMoreActive ? 'active' : ''}`}
          onClick={() => setMoreOpen(true)}
        >
          More
        </button>
      </nav>

      <Modal open={moreOpen} title="More" onClose={() => setMoreOpen(false)}>
        <div className="stack-3">
          <Button
            onClick={() => {
              setMoreOpen(false);
              navigate('/policy');
            }}
          >
            Policy and guardrails
          </Button>
          <Button
            onClick={() => {
              setMoreOpen(false);
              navigate('/security');
            }}
          >
            Connections and security
          </Button>
          <Button onClick={toggleTheme}>
            {isDark ? <SunIcon /> : <MoonIcon />}
            <span>{isDark ? 'Light theme' : 'Dark theme'}</span>
          </Button>
          <Button onClick={() => setResetOpen(true)}>Reset demo</Button>
        </div>
      </Modal>

      <ConfirmModal
        open={resetOpen}
        title="Reset demo?"
        message="This restores all sample messages, briefs, policy v3, connections, and the audit log."
        confirmLabel="Reset demo"
        danger={true}
        onConfirm={handleReset}
        onCancel={() => setResetOpen(false)}
      />

      <ToastRegion toasts={toasts} />
    </div>
  );
};
