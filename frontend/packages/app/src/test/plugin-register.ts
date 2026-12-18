// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { PluginInstallContext } from "@opencop/contributions/plugin";
import type { ContributionKind } from "@opencop/contributions/validation";

/**
 * The register method a plugin calls for each contribution kind. Keyed by
 * {@link ContributionKind}, so a new kind does not compile until it has a method here.
 */
export const REGISTER = {
    tools: "registerTool",
    toolbarItems: "registerToolbarItem",
    elementTypes: "registerElementType",
    elementMappers: "registerElementMapper",
    translations: "registerTranslations",
    detailsHeaders: "registerDetailsHeader",
    filterFields: "registerFilterField",
    pipelines: "registerPipeline",
    dataSourceSections: "registerDataSourceSection",
    pickResponses: "registerPickResponse",
    detailsCoordinateRows: "registerDetailsCoordinateRow",
    detailsEditForms: "registerDetailsEditForm",
    detailsInfoSections: "registerDetailsInfoSection",
    contextMenuItems: "registerContextMenuItem",
    backgroundServices: "registerBackgroundService",
    panels: "registerPanel",
} as const satisfies Record<ContributionKind, keyof PluginInstallContext>;

/** Every contribution kind, in {@link REGISTER}'s order: a tool before what names it. */
export const CONTRIBUTION_KINDS = Object.keys(REGISTER) as ContributionKind[];

/** Register `item` as a contribution of `kind` through `ctx`, as a plugin's install does. */
export function registerAs(ctx: PluginInstallContext, kind: ContributionKind, item: object): void {
    const method = REGISTER[kind];
    // A pick response is registered as (id, response); its fixture is one item.
    if (method === "registerPickResponse") {
        const { id, response } = item as { id: string; response: never };
        ctx.registerPickResponse(id, response);
    } else (ctx[method] as (item: object) => void)(item);
}
