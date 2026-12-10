import React from 'react';

export interface ToastItem {
  id: string;
  text: string;
}

export const ToastRegion: React.FC<{ toasts: ToastItem[] }> = ({ toasts }) => (
  <div className="br-toast-region" aria-live="polite" aria-atomic="true">
    {toasts.map((t) => (
      <div key={t.id} className="br-toast" role="status">
        {t.text}
      </div>
    ))}
  </div>
);
