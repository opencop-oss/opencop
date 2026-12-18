// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * `@opencop/contributions/plugin` — the plugin protocol: how a plugin declares itself
 * ({@link definePlugin}, `PluginManifest`) and the context its `install`
 * receives (`PluginInstallContext`). The host and plugins import the same declarations; the
 * manifest's rules are in `/validation`.
 */
export { definePlugin } from "./define-plugin.ts";
export { translationsFrom } from "../translation.ts";
export type { PluginModule } from "./define-plugin.ts";
export type { PluginManifest } from "./manifest.ts";
export type { PluginInstallContext } from "./context.ts";
