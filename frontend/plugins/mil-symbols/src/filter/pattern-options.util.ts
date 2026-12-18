// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { assertNever } from "assert-never";
import { catalogLabel } from "@opencop/mil-std-core";
import type { OcSelectItem } from "@opencop/ui";
import type { TFunction } from "i18next";
import { Catalog, defaultSymbolSidc, type SIDCSymbolSet } from "../core";
import { identityLabel, PICKABLE_IDENTITIES } from "../ui/classification/identity-label-keys";
import { items } from "../ui/editor.util";
import type { SidcPattern, SidcPatternPosition } from "./sidc-pattern.model";

/** The select value standing for an open position. Never a code: codes are digits. */
export const ANY = "any";

/**
 * The symbol sets a pattern browses: the default symbol's standard. A pattern leaves the
 * version digits open, so it matches codes of either standard; only the names come from one.
 */
export function patternSymbolSets(): readonly [string, SIDCSymbolSet][] {
    return patternCatalog().array;
}

function patternCatalog() {
    return Catalog.symbolSets(Catalog.standardOf(defaultSymbolSidc().version));
}

function symbolSetOf(pattern: SidcPattern): SIDCSymbolSet | undefined {
    return pattern.symbolSet === undefined ? undefined : patternCatalog().record[pattern.symbolSet];
}

const CONTEXTS = [
    ["0", "mil-symbols:symbolWizard.contextReality"],
    ["1", "mil-symbols:symbolWizard.contextExercise"],
    ["2", "mil-symbols:symbolWizard.contextSimulation"],
] as const;

const STATUSES = [
    ["0", "mil-symbols:symbolWizard.statusPresent"],
    ["1", "mil-symbols:symbolWizard.statusAnticipated"],
    ["2", "mil-symbols:symbolWizard.conditionFullyCapable"],
    ["3", "mil-symbols:symbolWizard.conditionDamaged"],
    ["4", "mil-symbols:symbolWizard.conditionDestroyed"],
    ["5", "mil-symbols:symbolWizard.conditionFullToCapacity"],
] as const;

/**
 * The codes a select position offers, given the pattern's parents; the entity positions are
 * picked in the tree instead, so they have none.
 */
export function positionOptions(
    pattern: SidcPattern,
    position: SidcPatternPosition,
    t: TFunction,
): OcSelectItem[] {
    const symbolSet = symbolSetOf(pattern);
    switch (position) {
        case "context":
            return CONTEXTS.map(([value, key]) => ({ value, label: t(key) }));
        case "identity":
            return PICKABLE_IDENTITIES.map((identity) => ({
                value: identity.code,
                label: identityLabel(identity, t),
            }));
        case "status":
            return STATUSES.map(([value, key]) => ({ value, label: t(key) }));
        case "symbolSet":
            return items([...patternSymbolSets()], t).filter((item) => item.value !== "00");
        case "amplifier":
            return items(Catalog.AMPLIFIERS.array, t);
        case "descriptor": {
            const amplifier =
                pattern.amplifier === undefined
                    ? undefined
                    : Catalog.AMPLIFIERS.record[pattern.amplifier];
            return amplifier ? items(Object.entries(amplifier.descriptors), t) : [];
        }
        case "modifier1":
            return items(Object.entries(symbolSet?.sectorOneModifiers ?? {}), t);
        case "modifier2":
            return items(Object.entries(symbolSet?.sectorTwoModifiers ?? {}), t);
        case "entity":
        case "entityType":
        case "entitySubType":
            return []; // picked in the tree
        default:
            return assertNever(position);
    }
}

/** The label of one fixed position, or its code when the catalog has no name for it. */
function positionLabel(
    pattern: SidcPattern,
    position: SidcPatternPosition,
    t: TFunction,
): string | undefined {
    const code = pattern[position];
    if (code === undefined) return undefined;
    if (position === "entity" || position === "entityType" || position === "entitySubType")
        return entityLabel(pattern, position, t) ?? code;
    return positionOptions(pattern, position, t).find((item) => item.value === code)?.label ?? code;
}

function entityLabel(
    pattern: SidcPattern,
    position: "entity" | "entityType" | "entitySubType",
    t: TFunction,
): string | undefined {
    const entity =
        pattern.entity === undefined ? undefined : symbolSetOf(pattern)?.entities[pattern.entity];
    const type =
        pattern.entityType === undefined ? undefined : entity?.entityTypes[pattern.entityType];
    const subtype =
        pattern.entitySubType === undefined
            ? undefined
            : type?.entitySubTypes[pattern.entitySubType];
    const node = { entity, entityType: type, entitySubType: subtype }[position];
    return node ? catalogLabel(node.localeKey, node.label, t) : undefined;
}

/**
 * A pattern in one line: identity first, then the symbol set and the entity path, then the
 * other fixed positions. `undefined` for an open pattern.
 */
export function describePattern(pattern: SidcPattern, t: TFunction): string | undefined {
    const label = (position: SidcPatternPosition) => positionLabel(pattern, position, t);
    const path = (["symbolSet", "entity", "entityType", "entitySubType"] as const)
        .map(label)
        .filter((part) => part !== undefined)
        .join(" › ");
    const parts = [
        label("identity"),
        path || undefined,
        label("context"),
        label("status"),
        label("amplifier"),
        label("descriptor"),
        label("modifier1"),
        label("modifier2"),
    ].filter((part) => part !== undefined);
    return parts.length > 0 ? parts.join(" · ") : undefined;
}
