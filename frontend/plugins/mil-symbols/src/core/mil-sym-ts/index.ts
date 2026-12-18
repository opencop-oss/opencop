// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The symbols core's one seam to mil-sym-ts: nothing else in this plugin imports the
 * library (enforced by `no-restricted-imports`). The core's modules reach it only
 * through what this barrel exports.
 */
export { symbolCatalog, catalogStandardOf } from "./catalog";
export type { CatalogStandard } from "./catalog";
export {
    getModifierKeys,
    isLegacy2525C,
    resolveStandard,
    router,
    standard,
    symbolCapable,
    symbolEditable,
} from "./capability";
