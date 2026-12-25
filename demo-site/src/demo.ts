// The showcase's script: the charts, and the button that resets their settings
import '../../lib/index';
import { clearSavedSettings } from './reset_settings';

/** Set just before the page reloads, so that it can say the reset is done */
const DONE_KEY = 'demo-site:settings-reset';

const button = document.querySelector<HTMLButtonElement>('#reset-settings')!;
const status = document.querySelector<HTMLElement>('#reset-status')!;

// Storage may be blocked, and then nothing is saved to reset
try {
  if (sessionStorage.getItem(DONE_KEY)) {
    sessionStorage.removeItem(DONE_KEY);
    // The reload moved focus to the top of the page: put it back
    button.focus();
    status.textContent = 'Chart settings are back to their defaults.';
  }
} catch { /* nothing to report */ }

button.addEventListener('click', () => {
  try {
    clearSavedSettings(localStorage);
    sessionStorage.setItem(DONE_KEY, 'yes');
  } catch {
    status.textContent = 'This browser isn\'t letting the page change saved settings.';
    return;
  }
  // The charts read their settings when they load
  location.reload();
});
