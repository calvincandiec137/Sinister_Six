import React from 'react';

export const Banner: React.FC<{
  tone?: 'info' | 'warning' | 'danger';
  children: React.ReactNode;
  action?: React.ReactNode;
}> = ({ tone = 'info', children, action }) => (
  <div className={`br-banner br-banner-${tone}`} role="status">
    <div>{children}</div>
    {action && <div>{action}</div>}
  </div>
);
