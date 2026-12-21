// RENDER GATE (Control Panel performance, 2026-12-20): decides whether a
// component's render can wait because nobody can see it.
//
// THE PROBLEM IT SOLVES. Every ParaComponent listens to the whole state
// (paracomponent.ts), so any reactive change, such as each arrow-key step
// through the chart, makes every Control Panel element render again: about
// 216 elements per key press (setting controls, tabs, dialogs), measured
// with the panel closed, when none of it is on screen. Most readers never
// open the panel, so this was paid on every key press for nothing.
//
// THE RULE. A render can wait when the element is inside a render gate root
// (the Control Panel, <para-control-panel>) and is not on screen:
// - the root is closed, and
// - the element is not inside an open dialog, and
// - the element does not itself hold an open dialog (a dialog component's
//   <fizz-dialog> is in its own shadow root, below it).
// Everything outside a root (the chart view, the aria-live region, the data
// table, the caption when it's outside the panel) always renders.
//
// What happens to a render that waits is ParaComponent.shouldUpdate()'s job;
// this file only answers "is it on screen?". Kept free of Lit and of the
// Control Panel's class so it can be unit-tested with plain DOM.
//
// BEST PRACTICE FOR NEW COMPONENTS: nothing to do. Any ParaComponent inside
// the Control Panel gets this automatically. A new kind of container that
// shows Control Panel content while the panel is closed (as dialogs do)
// must either use <fizz-dialog>, or be added to the rule here.

/** A component whose render can be put off: one that can be asked to render again */
export type GatedElement = HTMLElement & { requestUpdate(): void };

/**
 * An element whose content renders only while it's open, such as the
 * Control Panel. Components inside it ask it to render them later.
 */
export interface RenderGateRoot extends HTMLElement {
  /** Whether the root's content is on screen */
  readonly isOpen: boolean;
  /**
   * Remember `element`, whose render was put off, and render it when the
   * root opens or a dialog inside it opens
   */
  deferRender(element: GatedElement): void;
}

/**
 * Whether `node` is a render gate root. Recognized by its methods, so this
 * file doesn't import the Control Panel (which imports ParaComponent).
 */
export function isRenderGateRoot(node: Node): node is RenderGateRoot {
  return node instanceof HTMLElement && 'deferRender' in node && 'isOpen' in node;
}

/**
 * Whether `element` should render now. If not, `root` is the root to
 * register with for a later render; null when the element isn't on the page
 * at all (it renders again when it reconnects; see ParaComponent).
 */
export type RenderGateVerdict =
  | { render: true }
  | { render: false; root: RenderGateRoot | null };

/**
 * Whether `element` is on screen, or could be, and so should render now.
 * See the rule at the top of this file.
 */
export function renderGate(element: HTMLElement): RenderGateVerdict {
  // Off the page: nothing to show. (Until 2026-12-21 this was the closed
  // Control Panel's tabs, after its first opening; they stay on the page now,
  // hidden (tabs.ts), so this is only an element code took off the page.)
  if (!element.isConnected) return { render: false, root: null };
  // Walk up the flat tree: the path the browser actually renders, through
  // slots, so content slotted into a <dialog> finds that dialog
  for (let node = flatParent(element); node; node = flatParent(node)) {
    // Inside an open dialog: on screen, whatever the panel's state
    if (node instanceof HTMLDialogElement && node.open) return { render: true };
    if (isRenderGateRoot(node)) {
      return node.isOpen || holdsOpenDialog(element)
        ? { render: true }
        : { render: false, root: node };
    }
  }
  // Not inside a root: never gated
  return { render: true };
}

// A node's parent in the flat tree: the slot it's assigned to, else its
// parent, else (for a shadow root) its host
function flatParent(node: Node): Node | null {
  if (node instanceof Element && node.assignedSlot) return node.assignedSlot;
  if (node.parentNode) return node.parentNode;
  return node instanceof ShadowRoot ? node.host : null;
}

// Whether a <fizz-dialog> in the element's own shadow root is open. A
// dialog component (Text Options and the like) renders its <fizz-dialog>
// there, so the walk up from the component never passes through it.
// Shallow on purpose: a dialog further down belongs to another component,
// which checks for itself.
function holdsOpenDialog(element: HTMLElement): boolean {
  const dialogs = element.shadowRoot?.querySelectorAll('fizz-dialog') ?? [];
  for (const dialog of dialogs) {
    if ((dialog as Element & { isOpen?: boolean }).isOpen) return true;
  }
  return false;
}
