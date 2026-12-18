// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/** What an SIDC looks like as a string: exactly 20 digits. */
const SIDC_STRING = /^\d{20}$/;

/**
 * Whether a string is shaped like an SIDC at all.
 *
 * A *format* check, not a validity one: whether a well-formed SIDC is one a tool can draw is
 * that tool's own question.
 */
export function isSidcString(value: string | undefined): boolean {
    return value !== undefined && SIDC_STRING.test(value);
}

/**
 * What a 30-position code looks like: an SIDC's 20 digits plus positions 21-30, which 2525E
 * writes in hexadecimal (frame shape `A` is Sea Surface).
 */
const EXTENDED_SIDC_STRING = /^\d{20}[0-9A-Fa-f]{10}$/;

/** Whether a string is shaped like a 30-position code. A format check, like {@link isSidcString}. */
export function isExtendedSidcString(value: string | undefined): boolean {
    return value !== undefined && EXTENDED_SIDC_STRING.test(value);
}
