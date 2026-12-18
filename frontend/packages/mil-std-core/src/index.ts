// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * `@opencop/mil-std-core` — the MIL-STD code the MIL-STD plugins share: open source, headless,
 * no React. A plugin's own rules (which codes its tool draws, its catalog) stay in the plugin;
 * this package never names a plugin or a tool.
 *
 * The rendering libraries are reached only through their seams, `mil-sym-ts/` and `milsymbol/`. The editor parts are in the
 * `@opencop/mil-std-core/editor` subpath.
 */
export { SIDC, mergeStoredExtension } from "./sidc.ts";
export { isHistoryEntry } from "./history.ts";
export type { HistoryEntry } from "./history.ts";
export type { SIDCFields } from "./sidc.ts";
export { isLetterCode, readVersion } from "./sidc-version.ts";
export type { NumericEdition, SidcVersion } from "./sidc-version.ts";
export { STANDARD_IDENTITIES } from "./standard-identity.ts";
export type {
    StandardIdentity,
    StandardIdentityFrame,
    StandardIdentityKey,
} from "./standard-identity.ts";
export { validateCode } from "./validation.ts";
export { convert2525C, createStandard } from "./mil-sym-ts";
export type { ResolvedCode, Standard, StandardOptions, WrapperIconResult } from "./mil-sym-ts";
export { createIconRenderer } from "./render.ts";
export { createRouter } from "./route.ts";
export type { IconLibrary, IconRoute, IconRouter } from "./route.ts";
export type { IconRenderer, IconSource } from "./render.ts";
export type { ValidationResult } from "./validation.ts";
export {
    adoptLegacyEditorPreferences,
    adoptLegacyStorage,
    historyEnvelope,
    readHistoryEnvelope,
    readLegacyJson,
} from "./storage-adoption.ts";
export type { LegacySource } from "./storage-adoption.ts";
export { catalogLabel } from "./catalog-label.ts";
