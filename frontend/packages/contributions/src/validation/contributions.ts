// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type { ToolDescriptor } from "@opencop/tools";
import type { ContributedFilterField } from "../filter-field.ts";
import type { DataSourceSectionContribution } from "../data-source-section.ts";
import type {
    DetailsCoordinateRowContribution,
    DetailsEditFormContribution,
    DetailsHeaderContribution,
    DetailsInfoSectionContribution,
} from "../details.ts";
import type { PickResponseContribution } from "../pick-response.ts";
import type { ContextMenuItemContribution } from "../context-menu.ts";
import type { BackgroundServiceContribution } from "../background-service.ts";
import type { PanelContribution } from "../panel.ts";
import type { ElementMapper } from "../element-mapper.ts";
import type { ElementTypeRegistration } from "../element-type.ts";
import type { ToolbarItemContribution } from "../toolbar-item.ts";
import type { PipelineContribution } from "../pipeline.ts";
import type { TranslationContribution } from "../translation.ts";

/**
 * Everything one owner's install (or one turn on of its gate) recorded, by kind, as one
 * record — the {@link createContributionRecorder}'s output and the unit the set rules check
 * and the host commits, for natives and plugins alike.
 *
 * Host bookkeeping, not plugin API: a plugin contributes imperatively
 * (`ctx.registerTool(...)` and friends) and never constructs or reads this record.
 * It exists so the buffered registrations can be validated as a set before any of
 * them touch a live registry.
 *
 * A CLOSED, growing set of kinds. Each key here must have a validator in
 * `contributionValidators` (a `satisfies Record<ContributionKind, …>` check, so a kind
 * without one is a compile error), and the register method that records it maps to it in
 * the recorder's kind table (`KIND_OF`, checked the same way per register method).
 */
export interface Contributions {
    readonly tools?: readonly ToolDescriptor[];
    /** The same `ToolbarItemContribution` a native subject registers. */
    readonly toolbarItems?: readonly ToolbarItemContribution[];
    /** The same `ElementTypeRegistration` a native subject registers. */
    readonly elementTypes?: readonly ElementTypeRegistration[];
    /**
     * The same {@link ElementMapper} a native subject registers. Authoring guidance
     * lives on `PluginInstallContext.registerElementMapper`.
     */
    readonly elementMappers?: readonly ElementMapper[];
    readonly translations?: readonly TranslationContribution[];
    /** The same `DetailsHeaderContribution` a native subject registers. */
    readonly detailsHeaders?: readonly DetailsHeaderContribution[];
    /** The same `ContributedFilterField` a native subject registers. */
    readonly filterFields?: readonly ContributedFilterField[];
    /** The same `PipelineContribution` a native subject registers. */
    readonly pipelines?: readonly PipelineContribution[];
    /** The same `DataSourceSectionContribution` a native subject registers. */
    readonly dataSourceSections?: readonly DataSourceSectionContribution[];
    readonly pickResponses?: readonly PickResponseContribution[];
    readonly detailsCoordinateRows?: readonly DetailsCoordinateRowContribution[];
    readonly detailsEditForms?: readonly DetailsEditFormContribution[];
    readonly detailsInfoSections?: readonly DetailsInfoSectionContribution[];
    readonly contextMenuItems?: readonly ContextMenuItemContribution[];
    readonly backgroundServices?: readonly BackgroundServiceContribution[];
    readonly panels?: readonly PanelContribution[];
}

/** One contribution kind: a key of {@link Contributions}. */
export type ContributionKind = keyof Contributions;
