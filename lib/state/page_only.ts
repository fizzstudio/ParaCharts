// PAGE-ONLY SETTINGS: settings only the page itself may set, through its
// `config` (the attribute or property), or from its own code (ParaAPI,
// setConfigSetting()). Data can't set them: a manifest (often from a CMS or a
// third party), a style file, the page's CSS (which can come from anywhere a
// site pulls style sheets), or a reader's saved or imported preferences.
//
// For settings that choose code to run, or where to fetch it from: data must
// never choose code (#1518, item 1). Today, the downloaded voices' two
// folders: the runtime's folder is where the voice worker fetches
// onnxruntime-web from, so a manifest naming it chose the script a page ran.
// The worker now runs only files matching the tested version's hashes
// (speech/hosted/runtime_integrity.ts), so a wrong folder can't run other
// code; these stay page-only as a second layer, and because a manifest
// naming a server would still make every reader's browser contact it.
//
// Applied in readAuthorSettings() (manifests and style files), CSS_FORBIDDEN
// (CSS), SAVED_SETTING_PATHS (saved and imported preferences), and
// ParaState._syncPatchesToManifest() (so a page's own offer isn't written into
// the manifest as data).

/** The settings only the page itself may set */
export const PAGE_ONLY: readonly string[] = [
  'ui.voicing.downloadedModelsUrl',
  'ui.voicing.downloadedRuntimeUrl',
];

/** Whether only the page itself may set this setting (PAGE_ONLY) */
export function isPageOnly(path: string): boolean {
  return PAGE_ONLY.includes(path);
}
