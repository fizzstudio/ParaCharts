// Lets the page's charts use German, which isn't finished. Its own module,
// imported before ParaCharts, so that it's done before the first chart starts.
import { addDescriptionLanguage } from '../../../lib/l10n/languages';
import { addControlsStrings } from '../../../lib/l10n/l10n';
import { controlTextInUse } from './controls';
import { loadDrafts } from './drafts';

export const LANGUAGE = 'de';

/** What the translator has changed. The Control Panel's text is read from here as it's shown. */
export const drafts = loadDrafts(LANGUAGE);

addDescriptionLanguage(LANGUAGE);
addControlsStrings(LANGUAGE, (path) => controlTextInUse(path, drafts));
