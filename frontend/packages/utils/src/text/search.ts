// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Whether `text` contains the search `term`, ignoring case and the term's surrounding
 * whitespace. An empty term matches everything.
 */
export function matchesSearch(text: string, term: string): boolean {
    const needle = term.trim().toLocaleLowerCase();
    return needle === "" || text.toLocaleLowerCase().includes(needle);
}
