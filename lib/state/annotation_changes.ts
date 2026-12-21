// ANNOTATION CHANGES, MADE OBSERVABLE (2026-12-21, Control Panel rendering):
// the chart's annotations live in the ChartSignal Model and are changed in
// place (addAnnotation(), removeAnnotation(), and the rest), from many places:
// ParaState (highlights, line breaks, trend annotations on every arrow key
// while they're shown), the Notes tab, and a dragged marker (threshold.ts).
// The Model announces none of it, so a component that renders only for state
// it reads (ParaComponent.rendersOnStateReads) couldn't know the list it
// shows had changed; it only looked right because every state change used to
// re-render it anyway.
//
// So ParaState watches each Model it creates: every method that changes the
// annotations also calls onChange(), which bumps ParaState.annotationsVersion,
// and ParaState.annotations reads that counter (the same pattern as
// palettesVersion and keymapVersion). Watching here, in one place, catches
// every caller, including ones added later; asking each caller to remember a
// bump wouldn't.
//
// The better home is ChartSignal itself (a change event on Model); if it ever
// gets one, use that and delete this.

/** The Model methods that change its annotations */
export const ANNOTATION_CHANGING_METHODS = [
  'addAnnotation',
  'removeAnnotation',
  'editAnnotationText',
  'editAnnotationValue',
  'clearTemporaryAnnotations',
] as const;

type AnnotationChanging = {
  [M in typeof ANNOTATION_CHANGING_METHODS[number]]: (...args: never[]) => unknown
};

/**
 * Call `onChange` after each change to `model`'s annotations. Each method is
 * replaced on this one object only (not on the Model class, which other
 * charts on the page share), and still does what it did.
 */
export function watchAnnotationChanges(model: AnnotationChanging, onChange: () => void): void {
  for (const name of ANNOTATION_CHANGING_METHODS) {
    const original = model[name] as (...args: unknown[]) => unknown;
    (model as Record<string, unknown>)[name] = function (this: unknown, ...args: unknown[]) {
      const result = original.apply(this, args);
      onChange();
      return result;
    };
  }
}
