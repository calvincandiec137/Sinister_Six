import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../store/appStore';
import { LogoMark, MenuIcon } from './Icons';
import { Drawer, ReadinessBar } from './ui';

export const TopBar: React.FC = () => {
  const { openSignIn } = useApp();
  const [mobileMenu, setMobileMenu] = useState(false);

  const gatedNav = (route: string) => {
    setMobileMenu(false);
    openSignIn(true, { type: 'navigate', route });
  };

  return (
    <>
      <header className="topbar">
        <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, color: '#FFFFFF', fontWeight: 700, fontSize: 20, textDecoration: 'none' }}>
          <LogoMark size={22} />
          <span>BriefReady</span>
        </Link>
        <nav className="topbar__nav" aria-label="Main navigation">
          <button type="button" className="topbar__link" onClick={() => gatedNav('/inbox')}>Inbox</button>
          <button type="button" className="topbar__link" onClick={() => gatedNav('/clients')}>Clients</button>
          <button type="button" className="topbar__link" onClick={() => gatedNav('/dashboard')}>Dashboard</button>
        </nav>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="btn btn--outline btn--sm" onClick={() => openSignIn(false)}>
            Sign in
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm hamburger"
            aria-label="Open menu"
            style={{ color: '#FFFFFF' }}
            onClick={() => setMobileMenu(true)}
          >
            <MenuIcon size={20} color="#FFFFFF" />
          </button>
        </div>
      </header>
      <Drawer open={mobileMenu} title="Menu" onClose={() => setMobileMenu(false)}>
        <button type="button" className="btn btn--outline" onClick={() => gatedNav('/inbox')}>Inbox</button>
        <button type="button" className="btn btn--outline" onClick={() => gatedNav('/clients')}>Clients</button>
        <button type="button" className="btn btn--outline" onClick={() => gatedNav('/dashboard')}>Dashboard</button>
      </Drawer>
    </>
  );
};

export const AccountShell: React.FC<{
  title: string;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, headerActions, children }) => {
  const { currentUser, workspace, resetWorkspace, signOut } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [railOpen, setRailOpen] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const activeClient =
    workspace.clients.find((c) => c.id === workspace.activeClientId) ||
    workspace.clients.find((c) => c.workspace) ||
    null;

  const projectRoute = activeClient ? `/project/${activeClient.id}/review` : '/project/none';
  const unreadCount = workspace.clients.filter((c) => c.statusKind === 'new').length;

  const isActive = (prefix: string) => {
    if (prefix === '/') return location.pathname === '/';
    return location.pathname.startsWith(prefix);
  };

  const go = (path: string) => {
    setRailOpen(false);
    setMoreOpen(false);
    navigate(path);
  };

  return (
    <div className="shell">
      {railOpen && (
        <div
          onClick={() => setRailOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(13,27,42,0.55)', zIndex: 35 }}
        />
      )}
      <aside className={`rail ${railOpen ? 'rail--open' : ''}`} aria-label="Primary navigation">
        <Link to="/" className="rail__brand" onClick={() => setRailOpen(false)}>
          <LogoMark size={22} />
          <span>BriefReady</span>
        </Link>

        {activeClient && activeClient.workspace && (
          <div className="rail__pill">
            <div style={{ fontSize: 15, fontWeight: 700, color: '#FFFFFF' }}>{activeClient.projectName}</div>
            <div style={{ fontSize: 14, color: 'var(--on-dark-2)', marginBottom: 8 }}>{activeClient.name}</div>
            <ReadinessBar confirmed={activeClient.readinessConfirmed ?? 0} total={12} showText />
          </div>
        )}

        <nav className="rail__nav">
          <Link to="/" className={`rail__link ${isActive('/') ? 'rail__link--active' : ''}`} onClick={() => setRailOpen(false)}>
            <span>Home</span>
          </Link>
          <Link to="/dashboard" className={`rail__link ${isActive('/dashboard') ? 'rail__link--active' : ''}`} onClick={() => setRailOpen(false)}>
            <span>Dashboard</span>
          </Link>
          <Link to="/inbox" className={`rail__link ${isActive('/inbox') ? 'rail__link--active' : ''}`} onClick={() => setRailOpen(false)}>
            <span>Inbox</span>
            {unreadCount > 0 && <span className="rail__count">{unreadCount}</span>}
          </Link>
          <Link to="/clients" className={`rail__link ${isActive('/clients') ? 'rail__link--active' : ''}`} onClick={() => setRailOpen(false)}>
            <span>Clients</span>
          </Link>
          <Link to={projectRoute} className={`rail__link ${isActive('/project') ? 'rail__link--active' : ''}`} onClick={() => setRailOpen(false)}>
            <span>Project</span>
          </Link>

          <div className="rail__section">Settings</div>
          <Link to="/policy" className={`rail__link ${isActive('/policy') ? 'rail__link--active' : ''}`} onClick={() => setRailOpen(false)}>
            <span>Policy</span>
          </Link>
          <Link to="/connections" className={`rail__link ${isActive('/connections') ? 'rail__link--active' : ''}`} onClick={() => setRailOpen(false)}>
            <span>Connections</span>
          </Link>
        </nav>

        {!workspace.hasCompletedFirstAnalysis && (
          <div className="rail__start">
            <div style={{ fontWeight: 700, color: '#FFFFFF', marginBottom: 6 }}>Start here</div>
            <div>1. Paste a client message</div>
            <div>2. Review what is missing</div>
            <div>3. Send clear questions</div>
          </div>
        )}
      </aside>

      <div className="shell__main">
        <header className="header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <button
              type="button"
              className="btn btn--ghost btn--sm hamburger"
              aria-label="Toggle navigation"
              onClick={() => setRailOpen((v) => !v)}
            >
              <MenuIcon size={20} />
            </button>
            <h1 className="t-page-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {title}
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, position: 'relative' }}>
            {headerActions}
            <button
              type="button"
              aria-label="Account menu"
              aria-expanded={avatarOpen}
              onClick={() => setAvatarOpen((v) => !v)}
              style={{
                width: 44,
                height: 44,
                background: 'var(--navy-dark)',
                color: 'var(--accent)',
                border: '1px solid var(--navy-dark)',
                fontWeight: 700,
                fontSize: 15,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {currentUser?.initials || 'JD'}
            </button>
            {avatarOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: 50,
                  right: 0,
                  width: 220,
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  padding: 12,
                  zIndex: 50,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
                  <div style={{ fontWeight: 700 }}>{currentUser?.name}</div>
                  <div className="t-meta">{currentUser?.role}</div>
                </div>
                <button
                  type="button"
                  className="btn btn--outline btn--sm"
                  style={{ width: '100%' }}
                  onClick={() => {
                    setAvatarOpen(false);
                    resetWorkspace();
                  }}
                >
                  Reset workspace
                </button>
                <button
                  type="button"
                  className="btn btn--danger btn--sm"
                  style={{ width: '100%' }}
                  onClick={() => {
                    setAvatarOpen(false);
                    signOut();
                    navigate('/');
                  }}
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="content">{children}</main>
      </div>

      <nav className="mobile-bar" aria-label="Mobile bottom bar">
        <button type="button" className={`mobile-bar__item ${isActive('/') ? 'mobile-bar__item--active' : ''}`} onClick={() => go('/')}>
          Home
        </button>
        <button type="button" className={`mobile-bar__item ${isActive('/dashboard') ? 'mobile-bar__item--active' : ''}`} onClick={() => go('/dashboard')}>
          Dashboard
        </button>
        <button type="button" className={`mobile-bar__item ${isActive('/inbox') ? 'mobile-bar__item--active' : ''}`} onClick={() => go('/inbox')}>
          Inbox{unreadCount > 0 ? ` (${unreadCount})` : ''}
        </button>
        <button type="button" className="mobile-bar__item" onClick={() => setMoreOpen(true)}>
          More
        </button>
      </nav>

      <Drawer open={moreOpen} title="More" onClose={() => setMoreOpen(false)}>
        <button type="button" className="btn btn--outline" onClick={() => go('/clients')}>Clients</button>
        <button type="button" className="btn btn--outline" onClick={() => go(projectRoute)}>Project</button>
        <button type="button" className="btn btn--outline" onClick={() => go('/policy')}>Policy</button>
        <button type="button" className="btn btn--outline" onClick={() => go('/connections')}>Connections</button>
      </Drawer>
    </div>
  );
};
