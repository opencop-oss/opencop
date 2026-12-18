// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ComponentType } from "react";

/**
 * Static, declarative metadata a plugin exports, displayed on the admin plugin list. Which
 * OpenCOP release a plugin works with is not declared here: its package's pinned
 * `@opencop/*` peer version is, checked (major.minor) before the plugin's code is loaded.
 */
export interface PluginManifest {
    /**
     * Unique, stable owner id, `<namespace>.<name>`: lower-case words joined by
     * hyphens, with at least one dot (`acme.heatmap`). Namespaces the plugin's
     * contributions (`acme.heatmap:<contribution>`), so it cannot contain `:`. An id
     * held by one of the app's native plugins is refused at load.
     */
    readonly id: string;
    /** Human-readable display name. */
    readonly name: string;
    /** Plugin version (semver string). Displayed, not validated. */
    readonly version: string;
    readonly description?: string;
    readonly author?: string;
    /** Optional icon component shown in admin/list surfaces. */
    readonly icon?: ComponentType;
    /**
     * The legacy element type names (`LEGACY_TYPE_NAMES` in `@opencop/elements`) this plugin
     * registers: names from before element types were owner-scoped, which elements on the wire
     * and in storage still carry, so they are never prefixed. While the plugin is loaded the
     * host assigns each name to it, and only it may register that type. A name the host assigns
     * to one of its native subjects, or another loaded plugin claims, refuses the load
     * (`manifest.legacy-type-held`). A new type needs no claim: it is `<pluginId>:<name>`.
     */
    readonly legacyTypes?: readonly string[];
}
