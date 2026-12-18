// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// A header's own controls handle their clicks; a header click that lands on one is left to it.
const NESTED_CONTROL_SELECTOR = [
    "button",
    "a[href]",
    "input",
    "select",
    "textarea",
    "label",
    '[role="button"]',
    '[role="checkbox"]',
    '[role="switch"]',
    '[role="menuitem"]',
    '[role="slider"]',
].join(",");

/**
 * Whether a click that bubbled to a clickable header should be left alone: it landed on one of
 * the header's own controls, or came from portalled content (menus, tooltips) that bubbles
 * through React without being inside the header's DOM.
 */
export function ignoresHeaderClick(target: EventTarget, header: HTMLElement): boolean {
    if (!(target instanceof Node) || !header.contains(target)) return true;
    if (!(target instanceof Element)) return false;
    const control = target.closest(NESTED_CONTROL_SELECTOR);
    return control !== null && header.contains(control);
}
