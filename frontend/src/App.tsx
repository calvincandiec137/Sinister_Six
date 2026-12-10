import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DemoProvider } from './store/demoStore';
import { AppShell } from './components/AppShell';
import { HomeScreen } from './screens/HomeScreen';
import { ReviewScreen } from './screens/ReviewScreen';
import { InboxScreen } from './screens/InboxScreen';
import { ClientsScreen } from './screens/ClientsScreen';
import { PolicyScreen } from './screens/PolicyScreen';
import { SecurityScreen } from './screens/SecurityScreen';

export const App: React.FC = () => (
  <BrowserRouter>
    <DemoProvider>
      <AppShell>
        <Routes>
          <Route path="/" element={<HomeScreen />} />
          <Route path="/review" element={<ReviewScreen />} />
          <Route path="/review/:briefId" element={<ReviewScreen />} />
          <Route path="/inbox" element={<InboxScreen />} />
          <Route path="/inbox/:threadId" element={<InboxScreen />} />
          <Route path="/clients" element={<ClientsScreen />} />
          <Route path="/clients/:clientId" element={<ClientsScreen />} />
          <Route path="/policy" element={<PolicyScreen />} />
          <Route path="/security" element={<SecurityScreen />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
    </DemoProvider>
  </BrowserRouter>
);

export default App;
