import React from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  id: string;
  hint?: string;
}

export const Input: React.FC<InputProps> = ({ label, id, hint, className = '', ...rest }) => (
  <div className="stack-1">
    <label htmlFor={id} className="br-label">
      {label}
    </label>
    <input id={id} className={`br-input ${className}`} {...rest} />
    {hint && <span className="muted" style={{ fontSize: 13 }}>{hint}</span>}
  </div>
);

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  id: string;
  hint?: string;
}

export const Textarea: React.FC<TextareaProps> = ({ label, id, hint, className = '', ...rest }) => (
  <div className="stack-1">
    <label htmlFor={id} className="br-label">
      {label}
    </label>
    <textarea id={id} className={`br-textarea ${className}`} {...rest} />
    {hint && <span className="muted" style={{ fontSize: 13 }}>{hint}</span>}
  </div>
);

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  id: string;
}

export const Select: React.FC<SelectProps> = ({ label, id, className = '', children, ...rest }) => (
  <div className="stack-1">
    <label htmlFor={id} className="br-label">
      {label}
    </label>
    <select id={id} className={`br-select ${className}`} {...rest}>
      {children}
    </select>
  </div>
);
