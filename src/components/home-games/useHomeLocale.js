import { useEffect, useState } from 'react';
import { currentLocale, rememberLocale, t } from '../../lib/home-games/i18n.mjs';

// The visitor's Home Games language; English on the server and first paint,
// so server and client markup always match.
export default function useHomeLocale() {
  const [locale, setLocale] = useState('en');
  useEffect(() => {
    const read = () => setLocale(currentLocale());
    read();
    window.addEventListener('hg-lang', read);
    return () => window.removeEventListener('hg-lang', read);
  }, []);
  return { locale, tr: (text) => t(text, locale), choose: rememberLocale };
}

export function LanguageSwitch({ locale, choose }) {
  const next = locale === 'es' ? 'en' : 'es';
  return <button type="button" lang={next} onClick={() => choose(next)}
    style={{ minHeight: 36, padding: '4px 12px', borderRadius: 999, fontWeight: 700, color: '#eaf6ff', cursor: 'pointer',
      border: '1px solid #9fc6ea', background: 'linear-gradient(#3d5a78,#1a2c42)', boxShadow: 'inset 0 1px #e6f4ff88' }}>
    {next === 'es' ? 'Español' : 'English'}
  </button>;
}
