import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { SignInModal } from './components/SignInModal';
import { ClientsPage } from './pages/ClientsPage';
import { ConnectionsPage } from './pages/ConnectionsPage';
import { DashboardPage } from './pages/DashboardPage';
import { HomePage } from './pages/HomePage';
import { InboxPage } from './pages/InboxPage';
import { LandingPage } from './pages/LandingPage';
import { PolicyPage } from './pages/PolicyPage';
import { ProjectAskPage } from './pages/ProjectAskPage';
import { ProjectBriefPage } from './pages/ProjectBriefPage';
import { ProjectRepliesPage } from './pages/ProjectRepliesPage';
import { ProjectReviewPage } from './pages/ProjectReviewPage';
import { ProjectScopePage } from './pages/ProjectScopePage';
import { AppProvider, useApp } from './store/appStore';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { currentUser, openSignIn } = useApp();
  const location = useLocation();

  useEffect(() => {
    if (!currentUser) {
      openSignIn(true, { type: 'navigate', route: location.pathname + location.search });
    }
  }, [currentUser, location.pathname, location.search, openSignIn]);

  if (!currentUser) {
    return <LandingPage />;
  }
  return <>{children}</>;
};

const RootRoute: React.FC = () => {
  const { currentUser } = useApp();
  return currentUser ? <HomePage /> : <LandingPage />;
};

const ToastHost: React.FC = () => {
  const { toast } = useApp();
  if (!toast) return null;
  return (
    <div className="toast" role="status" aria-live="polite">
      {toast}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AppProvider>
        <Routes>
          <Route path="/" element={<RootRoute />} />
          <Route path="/project/:id/review" element={<ProjectReviewPage />} />
          <Route path="/project/:id/ask" element={<ProtectedRoute><ProjectAskPage /></ProtectedRoute>} />
          <Route path="/project/:id/replies" element={<ProtectedRoute><ProjectRepliesPage /></ProtectedRoute>} />
          <Route path="/project/:id/scope" element={<ProtectedRoute><ProjectScopePage /></ProtectedRoute>} />
          <Route path="/project/:id/brief" element={<ProtectedRoute><ProjectBriefPage /></ProtectedRoute>} />
          <Route path="/project/none" element={<ProtectedRoute><ProjectReviewPage /></ProtectedRoute>} />
          <Route path="/inbox" element={<ProtectedRoute><InboxPage /></ProtectedRoute>} />
          <Route path="/clients" element={<ProtectedRoute><ClientsPage /></ProtectedRoute>} />
          <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
          <Route path="/policy" element={<ProtectedRoute><PolicyPage /></ProtectedRoute>} />
          <Route path="/connections" element={<ProtectedRoute><ConnectionsPage /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <SignInModal />
        <ToastHost />
      </AppProvider>
    </BrowserRouter>
  );
};

export default App;
