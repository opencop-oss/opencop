// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { SIDC } from "@opencop/mil-std-core";
import { catalogStandardOf, symbolCatalog, type CatalogStandard } from "./mil-sym-ts";
import { GENERATED_SIDC_AMPLIFIERS } from "./sidc.generated";

export interface SIDCLabel {
    label: string;
    localeKey: string;
    /** `false` for a catalog folder the tool cannot place itself; absent means selectable. */
    selectable?: false;
}

export type SIDCMap = Record<string, SIDCLabel>;

export interface SIDCEntityType extends SIDCLabel {
    entitySubTypes: Record<string, SIDCLabel>;
}

export interface SIDCEntity extends SIDCLabel {
    entityTypes: Record<string, SIDCEntityType>;
}

export interface SIDCSymbolSet extends SIDCLabel {
    entities: Record<string, SIDCEntity>;
    specialEntitySubTypes?: Record<string, SIDCLabel>;
    sectorOneModifiers: Record<string, SIDCLabel>;
    sectorTwoModifiers?: Record<string, SIDCLabel>;
}

export interface SIDCAmplifier extends SIDCLabel {
    descriptors: SIDCMap;
}

export { SIDC, type SIDCFields } from "@opencop/mil-std-core";

/** The symbol a new Symbol draw starts from: a 2525D change 1 friendly land unit. */
export function defaultSymbolSidc(): SIDC {
    return new SIDC();
}

/** A code's symbol set in the Symbol tool's catalog for the standard its version digits name. */
export function symbolSetDataOf(sidc: SIDC): SIDCSymbolSet | undefined {
    return symbolCatalog(catalogStandardOf(sidc.version))[sidc.symbolSet];
}

// Wrapped exports: { record, array }

export interface SIDCData<T> {
    record: Record<string, T>;
    array: [string, T][];
}

function sidcData<T>(record: Record<string, T>): SIDCData<T> {
    return { record, array: Object.entries(record) };
}

export const AMPLIFIERS = sidcData<SIDCAmplifier>(GENERATED_SIDC_AMPLIFIERS);

/**
 * The Symbol tool's catalog for a standard, as `{ record, array }`: symbol sets built from the
 * library's table for that standard, holding only what the Symbol tool can draw.
 */
export function symbolSets(standard: CatalogStandard): SIDCData<SIDCSymbolSet> {
    return sidcData(symbolCatalog(standard));
}
