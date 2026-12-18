// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The camelCase translation key for a label: `"Action Point (General)"` → `"actionPointGeneral"`.
 *
 * Every character other than an ASCII letter or digit separates words. The first word is
 * lower-cased; each later word keeps its first character and lower-cases the rest, so
 * `"MedEvac"` → `"medevac"` and `"R3P"` → `"r3p"`. This is not lodash `camelCase`, which also
 * splits at case changes and digits (`"medEvac"`, `"r3P"`): keys already in translation files
 * were made with this rule.
 */
export function labelToLocaleKey(label: string): string {
    const words = label
        .replace(/[^a-zA-Z0-9\s]/g, " ")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    return words
        .map((w, i) =>
            i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
        )
        .join("");
}
