import { describe, expect, it } from 'vitest';
import {
  parseThemePreference,
  readThemePreference,
  resolveTheme,
  saveThemePreference,
  THEME_PREFERENCE_KEY,
} from '../src/services/theme';

describe('mode sombre', () => {
  it('utilise Auto par défaut et rejette les valeurs inconnues', () => {
    expect(parseThemePreference(undefined)).toBe('auto');
    expect(parseThemePreference('violet')).toBe('auto');
    expect(parseThemePreference('auto')).toBe('auto');
    expect(parseThemePreference('light')).toBe('light');
    expect(parseThemePreference('dark')).toBe('dark');
  });

  it('suit le système en Auto et force Clair ou Sombre sinon', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('persiste le choix par appareil', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    expect(readThemePreference(storage)).toBe('auto');
    saveThemePreference('dark', storage);
    expect(values.get(THEME_PREFERENCE_KEY)).toBe('dark');
    expect(readThemePreference(storage)).toBe('dark');
    saveThemePreference('auto', storage);
    expect(readThemePreference(storage)).toBe('auto');
  });
});
