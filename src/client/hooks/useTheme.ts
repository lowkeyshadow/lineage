import { useCallback, useEffect, useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'lineage-theme';
const listeners = new Set<() => void>();
let currentTheme: Theme | null = null;

function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function applyTheme(theme: Theme) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
  window.localStorage.setItem(STORAGE_KEY, theme);
}

function getTheme(): Theme {
  if (currentTheme === null) currentTheme = getInitialTheme();
  return currentTheme;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setTheme(next: Theme) {
  currentTheme = next;
  applyTheme(next);
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  applyTheme(getTheme());
}

export function useTheme() {
  const theme = useSyncExternalStore<Theme>(
    subscribe,
    getTheme,
    () => 'light',
  );

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme(getTheme() === 'dark' ? 'light' : 'dark');
  }, []);

  return { theme, toggleTheme };
}
