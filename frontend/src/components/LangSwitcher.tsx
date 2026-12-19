import React from 'react';
import { useDemo } from '../store/demoStore';
import { LANG_LABELS, type Lang } from '../i18n/translations';

const LANGS: Lang[] = ['en', 'hi', 'mr'];

export const LangSwitcher: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { lang, setLang } = useDemo();

  return (
    <div className={`lang-switcher ${className}`.trim()} role="group" aria-label="Language">
      {LANGS.map((code) => (
        <button
          key={code}
          type="button"
          className={`lang-btn ${lang === code ? 'is-active' : ''}`}
          aria-pressed={lang === code}
          onClick={() => setLang(code)}
        >
          {LANG_LABELS[code]}
        </button>
      ))}
    </div>
  );
};
