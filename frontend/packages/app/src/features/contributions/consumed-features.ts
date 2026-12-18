// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { watchboxFeature } from "~/plugins/watchbox/watchbox.feature";

/**
 * The backend features native subjects read, each declared by its subject. Kept apart from
 * the composition root, and importing only subjects' `*.feature.ts` modules, so naming a
 * consumed feature loads no subject.
 */
export const NATIVE_CONSUMED_FEATURES = [watchboxFeature] as const;
