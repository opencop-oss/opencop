// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Which edition of MIL-STD-2525 or APP-6 a stored symbol code is written in, read from the code
 * itself: the one reading of a code's edition, so two places that branch on it cannot disagree.
 *
 * Two families exist:
 *
 *   - **letter**: a 15-character MIL-STD-2525C code (10 to 15 characters when trailing positions
 *     are omitted) of letters, `-` and `*`, any case. The backend builds these, lowercase, for a
 *     TAK track with no SIDC of its own; 2525B codes share the layout and read as 2525C.
 *   - **numeric**: a 20- or 30-digit 2525D-and-later code whose first two digits name the edition.
 *
 * A *format* reading only: whether a library or a tool can draw the code is not answered here.
 */

/** The editions the version digits name, per the rendering library's `SymbolID.Version_*` constants. */
export type NumericEdition =
    | "APP-6D"
    | "2525D change 1"
    | "APP-6D change 2"
    | "2525E"
    | "APP-6E change 1"
    | "2525E change 1"
    | "APP-6E change 2";

/** A code's family and edition. */
export type SidcVersion =
    | { readonly family: "letter"; readonly edition: "2525C" }
    | {
          readonly family: "numeric";
          /** The code's first two digits, as stored. */
          readonly digits: string;
          /** The edition those digits name, or `null` for digits no edition uses. */
          readonly edition: NumericEdition | null;
      };

/** A letter code: 10 to 15 characters; position 1 a letter, positions 2-4 letters, `*` or `-`. */
const LETTER_CODE = /^[A-Za-z][A-Za-z*-][A-Za-z*-][A-Za-z*-][A-Za-z0-9*-]{6,11}$/;
/** A numeric code: 20 digits, or 30 with the 2525E extension. */
const NUMERIC_CODE = /^\d{20}(?:\d{10})?$/;

/**
 * `10` is shared by 2525D and APP-6D; the library reads it as APP-6D and asks 2525D producers to
 * write `11`. `12` and `13`/`14` are withdrawn or superseded but still name their editions.
 */
const NUMERIC_EDITIONS: Readonly<Record<string, NumericEdition>> = {
    "10": "APP-6D",
    "11": "2525D change 1",
    "12": "APP-6D change 2",
    "13": "2525E",
    "14": "APP-6E change 1",
    "15": "2525E change 1",
    "16": "APP-6E change 2",
};

/** Shared by every letter code, so frozen: a caller that mutated it would change every reading. */
const LETTER: SidcVersion = Object.freeze({ family: "letter", edition: "2525C" });

/** The family and edition of `code`, or `null` when it is neither a letter nor a numeric code. */
export function readVersion(code: string | undefined): SidcVersion | null {
    if (code === undefined) return null;
    if (LETTER_CODE.test(code)) return LETTER;
    if (!NUMERIC_CODE.test(code)) return null;
    const digits = code.slice(0, 2);
    return { family: "numeric", digits, edition: NUMERIC_EDITIONS[digits] ?? null };
}

/** The code is a MIL-STD-2525C letter code, whether or not any library can draw it. */
export function isLetterCode(code: string | undefined): boolean {
    return readVersion(code)?.family === "letter";
}
