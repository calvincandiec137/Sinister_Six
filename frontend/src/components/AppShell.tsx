import React, { useCallback, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useDemo } from '../store/demoStore';
import { useAccount } from '../store/account';
import { useHealth } from '../api/useHealth';
import { STRINGS } from '../copy/strings';
import { Badge } from './Badge';
import { Banner } from './Banner';
import { Button } from './Button';
import { ConfirmModal, Modal } from './Modal';
import {
  FolderIcon, GridIcon, HomeIcon, InboxIcon, LockIcon, MoonIcon, MoreIcon, UserIcon, PanelLeftIcon, PlugIcon, ResetIcon, ShieldIcon,
  SparkIcon, SunIcon, UsersIcon,
} from './Icons';
import { ToastRegion } from './Toast';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  match: (path: string) => boolean;
  badge?: string;
  demo?: boolean;
  /** Needs a guest ID or sign-in. */
  gated?: boolean;
}

const SIDEBAR_KEY = 'briefready:v1:sidebar';

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === 'collapsed';
  } catch {
    return false;
  }
}

/** Real AI status from GET /api/health. Never shows keys. `compact` = dot only (collapsed sidebar). */
const AiStatus: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { health, error } = useHealth();
  const ai = health?.ai;
  const lastErr = ai?.mode === 'ai' ? ai.last_error : null;
  const dot = error ? 'err' : !ai ? '' : ai.mode === 'ai' ? (lastErr ? 'warn' : 'ok') : 'warn';
  const title = error ? 'Server unreachable' : !ai ? 'Checking AI…' : ai.mode === 'ai' ? `AI · ${ai.provider === 'groq' ? 'Groq' : ai.provider}` : 'Rules-only mode';
  const detail = error ? 'Start the backend on port 8000.' : !ai ? '' : ai.mode === 'ai' ? ai.model ?? '' : 'No AI key configured';

  if (compact) {
    return (
      <div className="ai-chip ai-chip-compact" role="status" title={`${title}${detail ? ` — ${detail}` : ''}`}>
        <span className={`status-dot ${dot}`} />
        <span className="sr-only">{title}. {detail}</span>
      </div>
    );
  }
  return (
    <div className="ai-chip" role="status" title={lastErr || ai?.reason || undefined}>
      <span className="ai-chip-title"><span className={`status-dot ${dot}`} />{title}</span>
      {detail && <span className={`subtle ${ai?.mode === 'ai' ? 'mono' : ''}`} style={{ fontSize: 11 }}>{detail}</span>}
      {lastErr && <span className="subtle">Last AI call failed. See Connections.</span>}
    </div>
  );
};

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { state, dispatch, storageBlocked, theme, setTheme, toasts, showToast } = useDemo();
  const [resetOpen, setResetOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { kind, locked, promptSignIn, signOut } = useAccount();

  const unreadCount = state.threads.filter((t) => t.unread).length;
  const projectPath = state.lastProjectId ? `/projects/${state.lastProjectId}` : '/dashboard';
  const isDark = theme !== 'light';
  const toggleTheme = () => setTheme(isDark ? 'light' : 'dark');

  const toggleSidebar = useCallback(() => {
    setCollapsed((c) => {
      const next = !c;
      try {
        window.localStorage.setItem(SIDEBAR_KEY, next ? 'collapsed' : 'expanded');
      } catch {
        // storage blocked: keep the choice for this page only
      }
      return next;
    });
  }, []);

  const handleReset = () => {
    dispatch({ type: 'RESET_DEMO' });
    setResetOpen(false);
    setMoreOpen(false);
    showToast('Demo data reset');
    navigate('/new');
  };

  const workspace: NavItem[] = [
    { to: '/new', label: 'New brief', icon: <HomeIcon />, match: (p) => p === '/new' },
    { to: '/dashboard', label: 'Dashboard', icon: <GridIcon />, match: (p) => p.startsWith('/dashboard'), gated: true },
    ...(state.lastProjectId
      ? [{ to: projectPath, label: 'Current project', icon: <FolderIcon />, match: (p: string) => p.startsWith('/projects') }]
      : []),
    { to: '/inbox', label: 'Inbox', icon: <InboxIcon />, match: (p) => p.startsWith('/inbox'), demo: true, gated: true,
      badge: unreadCount > 0 ? String(unreadCount) : undefined },
    { to: '/clients', label: 'Clients', icon: <UsersIcon />, match: (p) => p.startsWith('/clients'), demo: true, gated: true },
  ];
  const settings: NavItem[] = [
    { to: '/policy', label: 'Policy and guardrails', icon: <ShieldIcon />, match: (p) => p.startsWith('/policy'), gated: true },
    { to: '/security', label: 'Connections and security', icon: <PlugIcon />, match: (p) => p.startsWith('/security'), gated: true },
  ];

  const renderLink = (item: NavItem) => {
    const active = item.match(pathname);
    if (item.gated && locked) {
      return (
        <button key={item.label} type="button" className="app-nav-link is-locked" onClick={() => promptSignIn(item.label.toLowerCase())}
          title={`${item.label}: needs a guest ID or sign-in`} aria-label={`${item.label} (locked: needs a guest ID or sign-in)`}>
          {item.icon}
          <span className="nav-text">{item.label}</span>
          <span className="nav-count nav-lock" aria-hidden="true"><LockIcon size={12} /></span>
        </button>
      );
    }
    return (
      <NavLink key={item.label} to={item.to} className={`app-nav-link ${active ? 'active' : ''}`}
        aria-current={active ? 'page' : undefined} title={collapsed ? `${item.label}${item.demo ? ' (demo)' : ''}` : undefined}>
        {item.icon}
        <span className="nav-text">{item.label}</span>
        {item.badge && <span className="nav-count"><Badge tone="violet">{item.badge}</Badge></span>}
        {item.demo && !item.badge && <span className="nav-count nav-demo subtle">demo</span>}
      </NavLink>
    );
  };

  const bottom: NavItem[] = [workspace[0], workspace[1], { ...workspace.find((w) => w.to === '/inbox')!, label: 'Inbox' },
    { to: projectPath, label: 'Project', icon: <FolderIcon />, match: (p) => p.startsWith('/projects') }];
  const isMoreActive = pathname.startsWith('/policy') || pathname.startsWith('/security') || pathname.startsWith('/clients');

  return (
    <div className="app-shell">
      <div className="app-body">
        <aside id="app-sidebar" className={`app-sidebar ${collapsed ? 'is-collapsed' : ''}`} aria-label="Primary navigation">
          <div className="sidebar-top">
            <div className="sidebar-head">
              <NavLink to="/" className="app-wordmark" aria-label="BriefReady home" title={collapsed ? 'BriefReady' : undefined}>
                <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
                <span className="nav-text">{STRINGS.appName}</span>
              </NavLink>
              <button type="button" className="sidebar-toggle" onClick={toggleSidebar}
                aria-controls="app-sidebar" aria-expanded={!collapsed}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
                <PanelLeftIcon />
              </button>
            </div>
            <nav aria-label="Workspace">
              <div className="nav-section-label">Workspace</div>
              <div className="app-nav">{workspace.map(renderLink)}</div>
            </nav>
            <nav aria-label="Settings">
              <div className="nav-section-label">Settings</div>
              <div className="app-nav">{settings.map(renderLink)}</div>
            </nav>
          </div>

          <div className="sidebar-foot">
            <div className={`account-chip ${collapsed ? 'is-compact' : ''}`}>
              <span className="account-avatar" aria-hidden="true"><UserIcon size={14} /></span>
              <span className="nav-text stack-0">
                <strong>{kind === 'guest' ? 'Guest ID' : kind === 'user' ? 'Signed in' : 'Not signed in'}</strong>
                <span className="subtle">{locked ? 'Review, questions and replies' : 'Everything unlocked'}</span>
              </span>
              {locked
                ? <button type="button" className="account-action" onClick={() => promptSignIn()}>Sign in</button>
                : <button type="button" className="account-action" onClick={signOut}>Sign out</button>}
            </div>
            <AiStatus compact={collapsed} />
            <div className="sidebar-actions">
              <Button size="sm" variant="ghost" onClick={toggleTheme} aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                title={isDark ? 'Light theme' : 'Dark theme'}>
                {isDark ? <SunIcon /> : <MoonIcon />}
                <span className="nav-text">{isDark ? 'Light' : 'Dark'}</span>
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setResetOpen(true)} aria-label="Reset demo data" title="Reset demo data">
                <ResetIcon />
                <span className="nav-text">Reset demo</span>
              </Button>
            </div>
          </div>
        </aside>

        <div className="app-column">
          <div className="demo-top-strip" role="note">
            <SparkIcon size={13} />
            <span>{STRINGS.topStrip}</span>
          </div>
          <main className="app-main" id="main">
            <div className="app-container stack-5">
              {state.killSwitch && (
                <Banner tone="danger"><strong>{STRINGS.killSwitchBanner}</strong></Banner>
              )}
              {storageBlocked && <Banner tone="warning">{STRINGS.storageWarning}</Banner>}
              {children}
            </div>
          </main>
        </div>
      </div>

      <nav className="app-bottom-bar" aria-label="Mobile navigation">
        {bottom.map((item) => item.gated && locked ? (
          <button key={item.label} type="button" className="app-bottom-item is-locked" onClick={() => promptSignIn(item.label.toLowerCase())}>
            {item.icon}
            <span>{item.label === 'New brief' ? 'New' : item.label}</span>
          </button>
        ) : (
          <NavLink key={item.label} to={item.to} className={`app-bottom-item ${item.match(pathname) ? 'active' : ''}`}
            aria-current={item.match(pathname) ? 'page' : undefined}>
            {item.icon}
            <span>{item.label === 'New brief' ? 'New' : item.label}{item.to === '/inbox' && unreadCount ? ` (${unreadCount})` : ''}</span>
          </NavLink>
        ))}
        <button type="button" className={`app-bottom-item ${isMoreActive ? 'active' : ''}`} onClick={() => setMoreOpen(true)}>
          <MoreIcon />
          <span>More</span>
        </button>
      </nav>

      <Modal open={moreOpen} title="More" onClose={() => setMoreOpen(false)}>
        <div className="stack-3">
          <AiStatus />
          {[{ to: '/clients', label: 'Clients (demo)' }, ...settings].map((s) => (
            <Button key={s.to} onClick={() => { setMoreOpen(false); if (locked) promptSignIn(s.label.toLowerCase()); else navigate(s.to); }}>
              {locked && <LockIcon size={13} />}{s.label}
            </Button>
          ))}
          {locked
            ? <Button variant="primary" onClick={() => { setMoreOpen(false); promptSignIn(); }}>Sign in or use guest ID</Button>
            : <Button onClick={() => { setMoreOpen(false); signOut(); }}>Sign out</Button>}
          <Button onClick={toggleTheme}>
            {isDark ? <SunIcon /> : <MoonIcon />}
            <span>{isDark ? 'Light theme' : 'Dark theme'}</span>
          </Button>
          <Button onClick={() => setResetOpen(true)}>Reset demo</Button>
        </div>
      </Modal>

      <ConfirmModal
        open={resetOpen}
        title="Reset demo data?"
        message="This restores the simulated inbox, sample clients, policy v3, connections and the demo audit log. Projects saved on the server are not affected."
        confirmLabel="Reset demo"
        danger={true}
        onConfirm={handleReset}
        onCancel={() => setResetOpen(false)}
      />

      <ToastRegion toasts={toasts} />
    </div>
  );
};
