import React from 'react';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  compact?: boolean;
}

export const Card: React.FC<CardProps> = ({
  compact = false,
  className = '',
  children,
  ...rest
}) => {
  const classes = ['br-card', compact ? 'br-card-sm' : '', className].filter(Boolean).join(' ');
  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  );
};
