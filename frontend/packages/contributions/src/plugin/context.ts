// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PluginContributionContext } from "../contribution-context.ts";

/**
 * The context passed to a plugin's `install(ctx)`: the register methods, which are the
 * contribution API, declared in `@opencop/contributions` beside their native twins.
 * Registering is a thin call taking one contract-shaped object; the host never hands a
 * plugin a prop bag or a large host reference (no `MapManager`, no stores).
 *
 * It is the same context a native subject registers through: every register method, and the
 * host capabilities (`host`, `queryClient`, `panels`, `whileAvailable`) for this owner.
 */
export type PluginInstallContext = PluginContributionContext;
