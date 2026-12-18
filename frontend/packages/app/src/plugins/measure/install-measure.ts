// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * The measure subject: an ephemeral ruler (line, polygon or circle) the
 * runtime holds no custody over. Its tool produces into the subject's own
 * draft pipeline, which draws the in-flight draft and the finished,
 * unsaved measurement (`measure.mapper.ts`), with the handles on top.
 *
 * Distinct from `features/measurements/`, which owns the operator's unit
 * system (metric / imperial) and is read by this subject's formatting.
 */
import { isEqual } from "lodash";
import {
    draftPipeline,
    translationsFrom,
    type PluginContributionContext,
} from "@opencop/contributions";
import { MEASURE_PIPELINE_ID, measureDescriptor, measureToolbarItem } from "./measure.descriptor";
import { measureProductPrimitives } from "./measure.mapper";

export function installMeasure(ctx: PluginContributionContext): void {
    for (const bundle of translationsFrom(
        import.meta.glob("./locales/*/*.json", { eager: true, import: "default" }),
    ))
        ctx.registerTranslations(bundle);
    ctx.registerPipeline(
        draftPipeline({
            id: MEASURE_PIPELINE_ID,
            selector: { select: (state) => state.units, equalityFn: isEqual },
            map: measureProductPrimitives,
        }),
    );
    ctx.registerTool(measureDescriptor);
    ctx.registerToolbarItem(measureToolbarItem);
}
