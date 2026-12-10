import React from 'react';
import { Card } from './Card';

export const EmptyState: React.FC<{
  title: string;
  body: string;
  action?: React.ReactNode;
}> = ({ title, body, action }) => (
  <Card className="stack-3">
    <h3>{title}</h3>
    <p className="muted">{body}</p>
    {action && <div>{action}</div>}
  </Card>
);
