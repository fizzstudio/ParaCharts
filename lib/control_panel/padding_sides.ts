// PADDING SIDES: the chart's padding setting (chart.padding: one to four
// numbers in CSS order, such as '8 30' or '10 20 30 40') as Spacing Options
// shows it, two sliders, top and bottom, and left and right, and back. Kept
// apart from the dialog, a Lit component, so it can be tested on plain
// values. DocumentView._parsePadding() reads the setting the same way.

/** The four sides, in pixels */
export interface PaddingSides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * The four sides of a padding setting, as CSS reads 1 to 4 numbers: one
 * for all sides; vertical, horizontal; top, horizontal, bottom; or top,
 * right, bottom, left. A value that isn't a number counts as 0.
 */
export function paddingSides(setting: string | number): PaddingSides {
  const v = String(setting).trim().split(/\s+/).map(n => parseFloat(n) || 0);
  const [a, b = a, c = a, d = b] = v;
  return { top: a, right: b, bottom: c, left: d };
}

/**
 * A padding setting for four sides, in its shortest CSS form: '8' when all
 * are equal, '8 30' when top equals bottom and left equals right, and so on.
 */
export function paddingSetting({ top, right, bottom, left }: PaddingSides): string {
  if (left === right) {
    if (top === bottom) return top === right ? `${top}` : `${top} ${right}`;
    return `${top} ${right} ${bottom}`;
  }
  return `${top} ${right} ${bottom} ${left}`;
}

/** The words paddingParts() uses, localized by the caller */
export interface PaddingWords {
  top: string;
  right: string;
  bottom: string;
  left: string;
  topAndBottom: string;
  leftAndRight: string;
  allSides: string;
}

/**
 * A padding setting as named sizes, in pixels, for a list (Minimal
 * Options' summary): all sides, when they match ("all sides", 8); top and
 * bottom, and left and right, when each pair matches; else each side.
 */
export function paddingParts(
  setting: string | number, words: PaddingWords,
): [name: string, px: number][] {
  const { top, right, bottom, left } = paddingSides(setting);
  if (top === right && top === bottom && top === left) return [[words.allSides, top]];
  if (top === bottom && left === right) return [[words.topAndBottom, top], [words.leftAndRight, left]];
  return [[words.top, top], [words.right, right], [words.bottom, bottom], [words.left, left]];
}
