'use client';

import { useEffect, useState } from 'react';

const KEY = 'pilgrim.theme';
type Theme = 'light' | 'dark';

export function ThemeControl() {
  const [theme, setTheme] = useState<Theme>('light');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = (value: Theme) => { document.documentElement.dataset.theme = value; setTheme(value); };
    const stored = localStorage.getItem(KEY);
    apply(stored === 'dark' || stored === 'light' ? stored : media.matches ? 'dark' : 'light');
    setReady(true);
    const onSystem = (event: MediaQueryListEvent) => { if (!localStorage.getItem(KEY)) apply(event.matches ? 'dark' : 'light'); };
    media.addEventListener('change', onSystem);
    return () => media.removeEventListener('change', onSystem);
  }, []);
  function toggle() {
    const next = theme === 'light' ? 'dark' : 'light';
    localStorage.setItem(KEY, next); document.documentElement.dataset.theme = next; setTheme(next);
  }
  return <button className="theme-toggle" type="button" onClick={toggle} aria-label={theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'} title={theme === 'light' ? 'Dark theme' : 'Light theme'}>{ready ? theme === 'light' ? '☾' : '☀' : '◐'}<span>{theme === 'light' ? 'Dark' : 'Light'}</span></button>;
}
