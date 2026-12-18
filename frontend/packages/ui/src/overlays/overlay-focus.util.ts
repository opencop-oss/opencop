// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/** Overlays that take focus in a portal, outside the DOM of the control that opened them. */
const OVERLAY_SELECTOR = '[role="dialog"], [role="alertdialog"], [role="listbox"]';

/**
 * Whether `element` sits inside an open dialog or listbox. Keyboard focus that moves there
 * from a control has not left the control's surface: closing the overlay returns focus to
 * the element that had it, which only works while that element is mounted and not inert.
 */
export function isInOverlay(element: EventTarget | null): boolean {
    return overlayOf(element) !== null;
}

/** The open dialog or listbox `element` sits in, or `null` outside one. */
export function overlayOf(element: EventTarget | null): Element | null {
    return element instanceof Element ? element.closest(OVERLAY_SELECTOR) : null;
}
