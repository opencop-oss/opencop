// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { isSidcString } from "./sidc-format.ts";

/**
 * Outcome of checking a typed code against one tool:
 *
 *  - `ok: true` — the tool accepts this code.
 *  - `kind: "invalid"` — a **format** error: not 20 digits. The operator mistyped.
 *  - `kind: "not-found"` — well formed, but outside the tool's capability: unknown to the
 *    library, a catalog header, or a code the tool does not draw. A tool never points at
 *    another tool; it knows only what it can handle.
 */
export type ValidationResult =
    | { ok: true }
    | { ok: false; kind: "invalid" }
    | { ok: false; kind: "not-found" };

const OK: ValidationResult = { ok: true };
const INVALID: ValidationResult = { ok: false, kind: "invalid" };
const NOT_FOUND: ValidationResult = { ok: false, kind: "not-found" };

/** Check `sidc`'s format, then whether the tool's `accepts` takes it. */
export function validateCode(sidc: string, accepts: (sidc: string) => boolean): ValidationResult {
    if (!isSidcString(sidc)) return INVALID;
    return accepts(sidc) ? OK : NOT_FOUND;
}
