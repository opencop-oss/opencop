// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ConsumedFeatureDeclaration } from "@opencop/contributions";

/**
 * The backend feature watchbox reads. The server enforces it for real:
 * `ManageWatchboxesUsecase` refuses watchbox changes from a caller outside its audience, so
 * watchbox registers its alert toasts, its drawing, its click, its panel and its tool only
 * while it is available. No installer and no React here, so the declaration reads without
 * installing the subject.
 */
export const watchboxFeature = {
    id: "watchbox",
    labelKey: "watchbox:feature.label",
    descriptionKey: "watchbox:feature.description",
    turnOffConsequenceKey: "watchbox:feature.turnOffConsequence",
} as const satisfies ConsumedFeatureDeclaration;
