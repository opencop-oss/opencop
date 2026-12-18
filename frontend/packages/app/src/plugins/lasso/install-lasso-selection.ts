// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The lasso-selection subject: a freehand trace whose completion becomes the
 * operator's current selection.
 *
 * The live trace is the tool's product, drawn by the subject's own draft
 * pipeline (`lasso.mapper.ts`); the completed ring is drawn by
 * `SelectionBoundaryLayer`, which the tool does not know about.
 */
import {
    draftPipeline,
    translationsFrom,
    type PluginContributionContext,
} from "@opencop/contributions";
import { LASSO_PIPELINE_ID, lassoDescriptor, lassoToolbarItem } from "./lasso.descriptor";
import { lassoProductPrimitives } from "./lasso.mapper";

export function installLassoSelection(ctx: PluginContributionContext): void {
    for (const bundle of translationsFrom(
        import.meta.glob("./locales/*/*.json", { eager: true, import: "default" }),
    ))
        ctx.registerTranslations(bundle);
    ctx.registerPipeline(draftPipeline({ id: LASSO_PIPELINE_ID, map: lassoProductPrimitives }));
    ctx.registerTool(lassoDescriptor);
    ctx.registerToolbarItem(lassoToolbarItem);
}
