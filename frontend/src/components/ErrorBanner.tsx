import React from 'react';
import { ApiError } from '../api/client';
import { Banner } from './Banner';

export const ErrorBanner: React.FC<{ error: Error | null; action?: React.ReactNode }> = ({ error, action }) => {
  if (!error) return null;
  const code = error instanceof ApiError ? error.code : null;
  return (
    <Banner tone="danger" action={action}>
      <span role="alert">
        {code && <strong>{code.replace(/_/g, ' ')}: </strong>}
        {error.message}
      </span>
    </Banner>
  );
};
