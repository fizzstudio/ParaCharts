// ParaComponent FIRST. The other modules here (aria_live's dialogs, dialog.ts,
// the settings controls) extend ParaComponent and import it back from this
// index: an import cycle. With it listed after them, whichever of them loads
// first finds this index half loaded, without ParaComponent yet, and fails
// with "Class extends value undefined". The app's bundle happened to load
// modules in an order that avoided it, but the unit tests' module runner
// didn't, so no test could load a component that reached this index
// (found writing src/tests/unit/view/page_notice_listeners.test.ts).
// paracomponent.ts imports only Lit and @lit-app/state, so loading it
// first is safe.
export * from './paracomponent';
export * from './aria_live';
export * from './dialog';
export * from './settings';
export * from './query_menu';
export * from './query_bar';
