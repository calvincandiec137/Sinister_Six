import React, { useState } from 'react';

export const Tooltip: React.FC<{
  text: string;
  children: React.ReactNode;
}> = ({ text, children }) => {
  const [open, setOpen] = useState(false);

  return (
    <span
      className="br-tooltip-wrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open && (
        <span className="br-tooltip-bubble" role="tooltip">
          {text}
        </span>
      )}
    </span>
  );
};
