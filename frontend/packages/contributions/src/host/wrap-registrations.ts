// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ContributionContext } from "../contribution-context.ts";

/** A context's registration members: every member but the availability gate. */
export type Registrations = Omit<ContributionContext, "whileAvailable">;

/**
 * `ctx`'s registrations, each run through `wrap`, which performs the registration and
 * returns the disposer to hand back. `panels`, `queryClient` and `host` register nothing, so
 * they pass straight through. Every member is listed: a member added to the context without an
 * entry here is a compile error, not an unwrapped registration.
 */
export function wrapRegistrations(
    ctx: Registrations,
    wrap: (register: () => () => void) => () => void,
): Registrations {
    return {
        registerTool: (tool) => wrap(() => ctx.registerTool(tool)),
        registerToolbarItem: (item) => wrap(() => ctx.registerToolbarItem(item)),
        registerElementType: (registration) => wrap(() => ctx.registerElementType(registration)),
        registerElementMapper: (mapper) => wrap(() => ctx.registerElementMapper(mapper)),
        registerPickResponse: (id, response) => wrap(() => ctx.registerPickResponse(id, response)),
        registerPipeline: (pipeline) => wrap(() => ctx.registerPipeline(pipeline)),
        registerDetailsHeader: (contribution) =>
            wrap(() => ctx.registerDetailsHeader(contribution)),
        registerDetailsCoordinateRow: (contribution) =>
            wrap(() => ctx.registerDetailsCoordinateRow(contribution)),
        registerDetailsEditForm: (contribution) =>
            wrap(() => ctx.registerDetailsEditForm(contribution)),
        registerDetailsInfoSection: (contribution) =>
            wrap(() => ctx.registerDetailsInfoSection(contribution)),
        registerFilterField: (field) => wrap(() => ctx.registerFilterField(field)),
        registerDataSourceSection: (section) => wrap(() => ctx.registerDataSourceSection(section)),
        registerContextMenuItem: (item) => wrap(() => ctx.registerContextMenuItem(item)),
        registerBackgroundService: (service) => wrap(() => ctx.registerBackgroundService(service)),
        registerPanel: (panel) => wrap(() => ctx.registerPanel(panel)),
        panels: ctx.panels,
        queryClient: ctx.queryClient,
        host: ctx.host,
        onSelectionAct: (listener) => wrap(() => ctx.onSelectionAct(listener)),
        registerTranslations: (bundle) => wrap(() => ctx.registerTranslations(bundle)),
    };
}
