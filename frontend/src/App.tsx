import React from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { DemoProvider } from './store/demoStore';
import { AccountProvider } from './store/account';
import { AppShell } from './components/AppShell';
import { RequireAccount } from './components/RequireAccount';
import { LandingPage } from './screens/landing/LandingPage';
import { NewBriefScreen } from './screens/NewBriefScreen';
import { DashboardScreen } from './screens/DashboardScreen';
import { ProjectScreen } from './screens/project/ProjectScreen';
import { InboxScreen } from './screens/InboxScreen';
import { ClientsScreen } from './screens/ClientsScreen';
import { PolicyScreen } from './screens/PolicyScreen';
import { SecurityScreen } from './screens/SecurityScreen';

const Shell: React.FC = () => (
  <AppShell>
    <Outlet />
  </AppShell>
);

const guard = (what: string, el: React.ReactNode) => <RequireAccount what={what}>{el}</RequireAccount>;

export const App: React.FC = () => (
  <BrowserRouter>
    <DemoProvider>
      <AccountProvider>
        <Routes>
          {/* The landing page is a standalone single page: no sidebar. */}
          <Route path="/" element={<LandingPage />} />
          <Route element={<Shell />}>
            <Route path="/new" element={<NewBriefScreen />} />
            <Route path="/projects/:projectId" element={<ProjectScreen />} />
            <Route path="/dashboard" element={guard('the dashboard', <DashboardScreen />)} />
            <Route path="/inbox" element={guard('the inbox', <InboxScreen />)} />
            <Route path="/inbox/:threadId" element={guard('the inbox', <InboxScreen />)} />
            <Route path="/clients" element={guard('clients', <ClientsScreen />)} />
            <Route path="/clients/:clientId" element={guard('clients', <ClientsScreen />)} />
            <Route path="/policy" element={guard('policy and guardrails', <PolicyScreen />)} />
            <Route path="/security" element={guard('connections and security', <SecurityScreen />)} />
          </Route>
          <Route path="/review/*" element={<Navigate to="/new" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AccountProvider>
    </DemoProvider>
  </BrowserRouter>
);

export default App;
