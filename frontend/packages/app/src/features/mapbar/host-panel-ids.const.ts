// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { landmarksOf, MAPBAR_PANEL_LAYOUT } from "@opencop/contributions";

/**
 * The ids of the mapbar's own panels in `mapbar.config.tsx`, which a contributed panel may
 * not take: the items of the mapbar's default layout. Kept apart from the config so the app
 * host can read them without importing every panel's component.
 */
export const HOST_PANEL_IDS: ReadonlySet<string> = new Set(landmarksOf(MAPBAR_PANEL_LAYOUT.layout));
