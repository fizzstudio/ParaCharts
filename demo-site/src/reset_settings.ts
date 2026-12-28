// RESET CHART SETTINGS: charts save the reader's settings in this browser, and
// every page of the site shares them, Storybook too. So a chart here may start
// in a mode the reader turned on somewhere else, and they need a way back.

/** What every ParaCharts key in localStorage starts with */
const PREFIX = 'paracharts:';

/** Remove what ParaCharts has saved, and nothing else (the site's origin is shared) */
export function clearSavedSettings(storage: Storage): void {
  // The keys are listed first, since removing one renumbers the rest
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
  for (const key of keys) {
    if (key?.startsWith(PREFIX)) storage.removeItem(key);
  }
}
