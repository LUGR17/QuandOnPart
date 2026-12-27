/* Applique le thème avant le premier rendu pour éviter un flash blanc. */
(() => {
  const KEY = 'quandonpart:theme-preference';
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const readPreference = () => {
    try {
      const stored = window.localStorage.getItem(KEY);
      return stored === 'light' || stored === 'dark' || stored === 'auto' ? stored : 'auto';
    } catch {
      return 'auto';
    }
  };
  const apply = () => {
    const preference = readPreference();
    const resolved = preference === 'auto' ? (media.matches ? 'dark' : 'light') : preference;
    document.documentElement.dataset.themePreference = preference;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    document.documentElement.style.backgroundColor = resolved === 'dark' ? '#0b0f14' : '#ffffff';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = resolved === 'dark' ? '#0b0f14' : '#ffffff';
  };
  apply();
  if (typeof media.addEventListener === 'function') media.addEventListener('change', apply);
  else if (typeof media.addListener === 'function') media.addListener(apply);
})();
