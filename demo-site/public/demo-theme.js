// THE DARK MODE SWITCH, on every page here. Light unless the reader chooses
// otherwise.
//
// The page has no theme setting of its own: it uses the one the charts save
// (color.themeMode, saved as `theme` in the reader's preferences), so the page
// and its charts always start out the same, and Reset chart settings resets
// both. site.css makes the charts' default light too, rather than the system's.
//
// A plain script, not a module, and loaded in the <head>: it runs before the
// page is drawn, so a reader who chose dark doesn't see a flash of white.
(() => {
  const PREFERENCES = 'paracharts:preferences:v1'; // lib/state/preference_manager.ts
  const root = document.documentElement;
  const systemDark = matchMedia('(prefers-color-scheme: dark)');

  const savedPreferences = () => {
    // Storage may be blocked, or hold something else
    try { return JSON.parse(localStorage.getItem(PREFERENCES)) ?? {}; } catch { return {}; }
  };

  const showTheme = (isDark) => {
    root.dataset.theme = isDark ? 'dark' : 'light';
    document.querySelector('#dark-mode')?.setAttribute('aria-checked', String(isDark));
  };

  const showSavedTheme = () => {
    const { theme } = savedPreferences();
    // Auto, which only a chart's Control Panel offers, follows the system
    showTheme(theme === 'dark' || (theme === 'auto' && systemDark.matches));
  };

  const chooseTheme = async (theme) => {
    showTheme(theme === 'dark');
    // Saved here and not only by the charts, since the team page has none
    try {
      localStorage.setItem(PREFERENCES, JSON.stringify({ ...savedPreferences(), theme }));
    } catch { /* it lasts until the page is closed */ }

    const charts = [...document.querySelectorAll('para-chart')];
    if (charts.length === 0) return;
    await customElements.whenDefined('para-chart');
    for (const chart of charts) {
      // Each when it's ready, so a slow one doesn't hold up the others
      chart.ready.then(() => chart.api.setConfigSetting('color.themeMode', theme));
    }
  };

  showSavedTheme();
  systemDark.addEventListener('change', showSavedTheme);

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector('#dark-mode');
    // Hidden in the HTML, since it does nothing without this script
    button.hidden = false;
    showSavedTheme();
    button.addEventListener('click', () => {
      chooseTheme(root.dataset.theme === 'dark' ? 'light' : 'dark');
    });
  });
})();
