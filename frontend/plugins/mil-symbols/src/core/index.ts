// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The symbols plugin's MIL-STD core: the shared open parts from `@opencop/mil-std-core` (the
 * SIDC class, validation, single icons) plus this plugin's own — the Symbol tool's capability,
 * the per-standard symbol catalog and the MIL-STD-2525C field mappings. Headless, no React.
 *
 * The rendering library is reached only through `mil-sym-ts/`, which this barrel does not
 * re-export; everything else in the plugin imports the core from here.
 */

export { SIDC, defaultSymbolSidc, symbolSetDataOf } from "./sidc.ts";
export type {
    SIDCData,
    SIDCFields,
    SIDCLabel,
    SIDCMap,
    SIDCEntityType,
    SIDCEntity,
    SIDCSymbolSet,
    SIDCAmplifier,
} from "./sidc.ts";

import { validateForSymbol } from "./validation.ts";

/** Symbol-tool SIDC validation (`ok` / `invalid` / `not-found`). */
export const Validator = { validateForSymbol } as const;
export type { ValidationResult } from "@opencop/mil-std-core";

import { isLegacy2525C, symbolCapable, symbolEditable } from "./mil-sym-ts";

/**
 * Which codes a `symbol` element may hold (what the Symbol tool draws), which of them it edits,
 * and the 2525C shape it draws but never edits.
 */
export const Capability = { symbolCapable, symbolEditable, isLegacy2525C } as const;

import { notFound, notFoundPreview, render, renderPreview } from "./render.ts";

/** mil-sym-ts icon rendering, previews, and the Not Found marker. */
export const Renderer = { render, renderPreview, notFound, notFoundPreview } as const;
export type { IconSource, RenderResult } from "./render.ts";

import { AMPLIFIERS, symbolSets } from "./sidc.ts";
import { catalogStandardOf, getModifierKeys } from "./mil-sym-ts";

/** The amplifiers, the Symbol tool's per-standard catalog, and the modifiers a code accepts. */
export const Catalog = {
    AMPLIFIERS,
    symbolSets,
    standardOf: catalogStandardOf,
    getModifierKeys,
} as const;
export type { CatalogStandard } from "./mil-sym-ts";

import {
    SIDC_FIELD_RANGES,
    STANDARD_IDENTITIES,
    SYMBOL_SETS,
    standardIdentitiesToLegacyC,
    symbolSetsToLegacyC,
} from "./legacy-c.ts";

/** MIL-STD-2525D ⇄ 2525C field mappings and SIDC field offsets. */
export const LegacyC = {
    SIDC_FIELD_RANGES,
    STANDARD_IDENTITIES,
    SYMBOL_SETS,
    standardIdentitiesToLegacyC,
    symbolSetsToLegacyC,
} as const;
export type {
    SidcFieldRange,
    StandardIdentityFrame,
    StandardIdentityOption,
    SymbolSetOption,
} from "./legacy-c.ts";
