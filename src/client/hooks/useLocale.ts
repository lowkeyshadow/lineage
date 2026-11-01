import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { Locale, TranslationDictionary } from '../lib/i18n/types';
import { en } from '../lib/i18n/locales/en';
import { hi } from '../lib/i18n/locales/hi';

const STORAGE_KEY = 'lineage_locale';
const listeners = new Set<() => void>();
let currentLocale: Locale | null = null;

const DICTIONARIES: Record<Locale, TranslationDictionary> = { en, hi };

function getInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'en';
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === 'en' || stored === 'hi') return stored;
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('hi')) {
    return 'hi';
  }
  return 'en';
}

function applyLocale(locale: Locale) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
  window.localStorage.setItem(STORAGE_KEY, locale);
}

function getLocaleSnapshot(): Locale {
  if (currentLocale === null) {
    currentLocale = getInitialLocale();
  }
  return currentLocale;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setLocale(next: Locale) {
  currentLocale = next;
  applyLocale(next);
  listeners.forEach((listener) => listener());
}

if (typeof window !== 'undefined') {
  applyLocale(getLocaleSnapshot());
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY && (event.newValue === 'en' || event.newValue === 'hi')) {
      currentLocale = event.newValue;
      listeners.forEach((listener) => listener());
    }
  });
}

type NestedKey<T> = T extends object
  ? { [K in keyof T]: `${Exclude<K, symbol>}${NestedKey<T[K]> extends never ? '' : `.${NestedKey<T[K]>}`}` }[keyof T]
  : never;

export type TranslationKey = NestedKey<TranslationDictionary>;

function resolvePath(obj: unknown, path: string): string | undefined {
  const parts = path.split('.');
  let current: unknown = obj;
  for (const part of parts) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === 'string' ? current : undefined;
}

export function useLocale() {
  const locale = useSyncExternalStore<Locale>(
    subscribe,
    getLocaleSnapshot,
    () => 'en',
  );

  useEffect(() => {
    applyLocale(locale);
  }, [locale]);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>): string => {
      const dict = DICTIONARIES[locale] || en;
      let text = resolvePath(dict, key) || resolvePath(en, key) || key;
      if (params) {
        for (const [pKey, pVal] of Object.entries(params)) {
          text = text.replace(new RegExp(`{${pKey}}`, 'g'), String(pVal));
        }
      }
      return text;
    },
    [locale],
  );

  return {
    locale,
    setLocale,
    t,
    isHindi: locale === 'hi',
  };
}
