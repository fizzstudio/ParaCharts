// Lets the page's charts use German, which isn't finished. Its own module,
// imported before ParaCharts, so that it's done before the first chart starts.
import { addDescriptionLanguage } from '../../../lib/l10n/languages';

export const LANGUAGE = 'de';

addDescriptionLanguage(LANGUAGE);
