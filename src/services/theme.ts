export type ThemePreference = 'auto' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_PREFERENCE_KEY = 'quandonpart:theme-preference';
export const LIGHT_THEME_COLOR = '#ffffff';
export const DARK_THEME_COLOR = '#0b0f14';

export function parseThemePreference(value: unknown): ThemePreference {
  return value === 'light' || value === 'dark' || value === 'auto' ? value : 'auto';
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  if (preference === 'light' || preference === 'dark') return preference;
  return systemDark ? 'dark' : 'light';
}

interface ThemeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function browserStorage(): ThemeStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function readThemePreference(storage: ThemeStorage | undefined = browserStorage()): ThemePreference {
  try {
    return parseThemePreference(storage?.getItem(THEME_PREFERENCE_KEY));
  } catch {
    return 'auto';
  }
}

export function saveThemePreference(
  preference: ThemePreference,
  storage: ThemeStorage | undefined = browserStorage(),
): void {
  try {
    storage?.setItem(THEME_PREFERENCE_KEY, preference);
  } catch {
    // Le thème reste appliqué pour la session même si le stockage est bloqué.
  }
}

export function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyTheme(
  preference: ThemePreference,
  systemDark: boolean = systemPrefersDark(),
  doc: Document = document,
): ResolvedTheme {
  const resolved = resolveTheme(preference, systemDark);
  doc.documentElement.dataset.themePreference = preference;
  doc.documentElement.dataset.theme = resolved;
  doc.documentElement.style.colorScheme = resolved;
  doc.documentElement.style.backgroundColor = resolved === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  const meta = doc.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = resolved === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR;
  return resolved;
}

export function setThemePreference(preference: ThemePreference): ResolvedTheme {
  saveThemePreference(preference);
  return applyTheme(preference);
}

let systemListenerInstalled = false;

export function initializeTheme(): ThemePreference {
  const preference = readThemePreference();
  applyTheme(preference);
  if (!systemListenerInstalled && typeof window !== 'undefined') {
    systemListenerInstalled = true;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => {
      const current = readThemePreference();
      if (current === 'auto') applyTheme(current, event.matches);
    };
    if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange);
    else media.addListener(onChange);
  }
  return preference;
}
