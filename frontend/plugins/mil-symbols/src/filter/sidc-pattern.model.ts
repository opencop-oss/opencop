// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { MASK_WILDCARD } from "@opencop/ui";

const SIDC_PATTERN_LENGTH = 20;

/** Each position's place in the code, in SIDC order. */
const SIDC_PATTERN_LAYOUT = [
    { position: "context", offset: 2, length: 1 },
    { position: "identity", offset: 3, length: 1 },
    { position: "symbolSet", offset: 4, length: 2 },
    { position: "status", offset: 6, length: 1 },
    { position: "amplifier", offset: 8, length: 1 },
    { position: "descriptor", offset: 9, length: 1 },
    { position: "entity", offset: 10, length: 2 },
    { position: "entityType", offset: 12, length: 2 },
    { position: "entitySubType", offset: 14, length: 2 },
    { position: "modifier1", offset: 16, length: 2 },
    { position: "modifier2", offset: 18, length: 2 },
] as const;

export type SidcPatternPosition = (typeof SIDC_PATTERN_LAYOUT)[number]["position"];

/**
 * A 2525D-family SIDC pattern: each position either fixed to a code or open (absent). As a
 * `MATCHES_MASK` mask it is 20 characters, `?` where open. The version digits are always open,
 * so a pattern matches 2525D, 2525E and APP-6D codes alike.
 *
 * An open entity type means "the entity and everything below it", which is what picking a
 * folder means in a filter.
 */
export type SidcPattern = Readonly<Partial<Record<SidcPatternPosition, string>>>;

/** The spans the form has no control for, always open: the version digits and HQ/TF/dummy. */
const UNEDITED_SPANS = [
    { offset: 0, length: 2 },
    { offset: 7, length: 1 },
] as const;

/** Each position's parent: it can only be set once the parent is, and resets with it. */
const PARENT: Partial<Record<SidcPatternPosition, SidcPatternPosition>> = {
    entity: "symbolSet",
    entityType: "entity",
    entitySubType: "entityType",
    modifier1: "symbolSet",
    modifier2: "symbolSet",
    descriptor: "amplifier",
};

function dependents(position: SidcPatternPosition): SidcPatternPosition[] {
    return (Object.keys(PARENT) as SidcPatternPosition[]).filter(
        (candidate) => PARENT[candidate] === position,
    );
}

/** Sets or opens one position, opening every position that depended on its old value. */
export function withPosition(
    pattern: SidcPattern,
    position: SidcPatternPosition,
    code: string | undefined,
): SidcPattern {
    const next: Partial<Record<SidcPatternPosition, string>> = { ...pattern };
    const clear = (target: SidcPatternPosition) => {
        delete next[target];
        dependents(target).forEach(clear);
    };
    if (pattern[position] !== code) dependents(position).forEach(clear);
    if (code === undefined) delete next[position];
    else next[position] = code;
    return next;
}

/** Whether a position can be set: it has no parent, or its parent is set. */
export function isPositionAvailable(pattern: SidcPattern, position: SidcPatternPosition): boolean {
    const parent = PARENT[position];
    return parent === undefined || pattern[parent] !== undefined;
}

/** Whether the pattern fixes nothing, so it would match every symbol. */
export function isOpenPattern(pattern: SidcPattern): boolean {
    return SIDC_PATTERN_LAYOUT.every(({ position }) => pattern[position] === undefined);
}

export function toMask(pattern: SidcPattern): string {
    const chars = Array<string>(SIDC_PATTERN_LENGTH).fill(MASK_WILDCARD);
    for (const { position, offset, length } of SIDC_PATTERN_LAYOUT) {
        const code = pattern[position];
        if (code === undefined) continue;
        for (let i = 0; i < length; i++) chars[offset + i] = code[i];
    }
    return chars.join("");
}

/**
 * The pattern a mask spells, or `undefined` for one this editor doesn't produce: the wrong
 * length, fixed version or HQ/TF/dummy digits, a position partly open, a non-digit, or a
 * position set while its parent is open.
 */
export function fromMask(mask: string): SidcPattern | undefined {
    if (mask.length !== SIDC_PATTERN_LENGTH) return undefined;
    const open = (offset: number, length: number) =>
        mask.slice(offset, offset + length) === MASK_WILDCARD.repeat(length);
    if (!UNEDITED_SPANS.every(({ offset, length }) => open(offset, length))) return undefined;
    const pattern: Partial<Record<SidcPatternPosition, string>> = {};
    for (const { position, offset, length } of SIDC_PATTERN_LAYOUT) {
        if (open(offset, length)) continue;
        const slice = mask.slice(offset, offset + length);
        if (!/^\d+$/.test(slice)) return undefined;
        pattern[position] = slice;
    }
    const orphaned = SIDC_PATTERN_LAYOUT.some(
        ({ position }) =>
            pattern[position] !== undefined && !isPositionAvailable(pattern, position),
    );
    return orphaned ? undefined : pattern;
}
