// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/** The glow's reach below the underline; the clip below leaves exactly this much room. */
const GLOW_DEPTH = "8px";

/**
 * The underline turns `color` and glows downward only, across its full width. A box-shadow's
 * blur also spreads sideways, so the field clips its painting to its own left, right and top
 * edges while focused, leaving room only below.
 */
function underlineGlow(color: string) {
    return {
        borderColor: color,
        boxShadow: "0 1px 0 0 var(--shadow-color), 0 2px 6px 0 var(--shadow-color)",
        shadowColor: color,
        clipPath: `inset(0 0 -${GLOW_DEPTH} 0)`,
        outline: "0",
    } as const;
}

const FOCUS = underlineGlow("brand.focusRing");
const INVALID_FOCUS = underlineGlow("red.focusRing");

/**
 * Focus on a `flushed` (underline-only) field. Sets `_focus` as well as `_focusVisible`: the base
 * recipes' `_focus` glow on every side is emitted after `_focusVisible` and would win.
 */
export const FLUSHED_FOCUS = { _focus: FOCUS, _focusVisible: FOCUS } as const;

/** {@link FLUSHED_FOCUS} for an invalid field. */
export const FLUSHED_INVALID_FOCUS = {
    _focus: INVALID_FOCUS,
    _focusVisible: INVALID_FOCUS,
} as const;

/** {@link FLUSHED_FOCUS} plus the open and expanded states of a select trigger. */
export const FLUSHED_TRIGGER_FOCUS = { ...FLUSHED_FOCUS, _open: FOCUS, _expanded: FOCUS } as const;
