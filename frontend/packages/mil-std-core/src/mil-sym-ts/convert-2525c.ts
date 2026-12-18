// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { C2DLookup } from "@armyc2.c5isr.renderer/mil-sym-ts-web";
import { isLetterCode } from "../sidc-version";

/**
 * The code a plugin's `Standard` looks up for a stored code (its `prepare` step): a 15-character
 * MIL-STD-2525C letter code becomes its 2525D equivalent through the library's own conversion
 * table, and any other code is returned as stored. `null` when the table has no conversion for a
 * letter code. Short forms are padded to 15 with `-`, and the code is upper-cased first: the table
 * holds uppercase keys only, and the backend writes TAK codes in lowercase.
 *
 * The stored code is never rewritten: the result is only what the library looks up and draws.
 */
export function convert2525C(sidc: string): string | null {
    if (!isLetterCode(sidc)) return sidc;
    return C2DLookup.getInstance().getDCode(sidc.toUpperCase().padEnd(15, "-")) ?? null;
}
