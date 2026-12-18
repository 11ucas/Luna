import type { VerificationKind } from "../types";

/** The part of a display the capsule placement needs (matches `Display` from `nsh/desktop`). */
export interface CapsuleDisplay {
  bounds: { origin: { x: number; y: number }; size: { width: number; height: number } };
  cutouts: { origin: { x: number; y: number }; size: { width: number; height: number } }[];
}

/** Where the capsule window goes, in screen points. */
export interface CapsulePlacement {
  /** True when the display has a camera housing (notch) the capsule grows out of. */
  notch: boolean;
  /** Height of the notch; 0 without one. The capsule content sits below it. */
  notchHeight: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The height of the capsule's content row. */
export const CAPSULE_ROW_HEIGHT = 52;
/** Gap between the top of a notch-less screen and the capsule. */
export const CAPSULE_TOP_GAP = 10;

/**
 * Places the capsule at the top centre of `display`. On a display with a
 * camera housing (a notched MacBook) the window starts at the notch's top edge
 * and is at least wide enough to wrap the notch, so the capsule looks like it
 * grows out of it; elsewhere it floats just below the top edge as a pill.
 */
export function capsulePlacement(display: CapsuleDisplay, kind: VerificationKind): CapsulePlacement {
  const bounds = display.bounds;
  const cutout = display.cutouts.find((c) => c.size.width > 0 && c.size.height > 0) ?? null;
  if (cutout) {
    const contentWidth = kind === "code" ? 560 : 620;
    const width = Math.max(contentWidth, Math.ceil(cutout.size.width) + 300);
    const height = Math.ceil(cutout.size.height) + CAPSULE_ROW_HEIGHT;
    return {
      notch: true,
      notchHeight: Math.ceil(cutout.size.height),
      width,
      height,
      x: Math.round(cutout.origin.x + cutout.size.width / 2 - width / 2),
      y: Math.round(cutout.origin.y),
    };
  }
  const width = kind === "code" ? 520 : 584;
  const height = CAPSULE_ROW_HEIGHT;
  return {
    notch: false,
    notchHeight: 0,
    width,
    height,
    x: Math.round(bounds.origin.x + (bounds.size.width - width) / 2),
    y: Math.round(bounds.origin.y + CAPSULE_TOP_GAP),
  };
}
