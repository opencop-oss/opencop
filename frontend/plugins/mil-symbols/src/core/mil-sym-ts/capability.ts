// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { convert2525C, createRouter, createStandard, isLetterCode } from "@opencop/mil-std-core";

/**
 * Which codes the Symbol tool draws and edits, answered through this plugin's router (from
 * `@opencop/mil-std-core`): the library's own tables give a code's facts, and the router names
 * the library that draws it — milsymbol wherever it can, mil-sym-ts otherwise.
 *
 * A 15-character MIL-STD-2525C code (what the backend builds for a TAK track with no SIDC of its
 * own, always lowercase) is converted to its 2525D equivalent for its facts, through the
 * library's own table; a code the table cannot convert has no facts, and draws when milsymbol
 * has it (2525B-only codes TAK sends, for one). A 2525C code is drawn and previewed, never
 * edited: the Symbol tool edits 20-digit SIDCs only ({@link isLegacy2525C}).
 *
 * Asking every question through the one router is what keeps a code from being drawable on one
 * surface and unknown on another.
 */

/** This plugin's view of the library: code resolution and single icons, a 2525C code converted first. */
export const standard = createStandard({ prepare: convert2525C });

export const { resolveStandard, getModifierKeys } = standard;

/** The library each code's icon is drawn by, and the code's facts. */
export const router = createRouter(standard);

/** The code has the MIL-STD-2525C shape, whether or not the library can convert it. */
export function isLegacy2525C(sidc: string): boolean {
    return isLetterCode(sidc);
}

/**
 * A `symbol` element may hold this code: the router names a library for it (it is known to one
 * and not a catalog header), and it is not a multipoint graphic.
 */
export function symbolCapable(sidc: string): boolean {
    const route = router.route(sidc);
    return !!route && !route.facts?.multiPoint;
}

/**
 * The Symbol tool edits and accepts as typed input this code: one it may hold whose own code has
 * a row in its standard's table (after the `10` → `11` fallback). A code only milsymbol knows,
 * such as a version `12` code or a 2525B-only one, is drawn but not edited: the editor's catalog,
 * modifiers and fields come from that table.
 */
export function symbolEditable(sidc: string): boolean {
    return symbolCapable(sidc) && resolveStandard(sidc) !== null;
}
