// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

export {
    describeOrigin,
    nativeOwner,
    pluginOwner,
    type ContributionOrigin,
    type ContributionOwner,
    type OwnerKind,
} from "./origin.ts";
export { ContributionOwnerScope } from "./owner-scope.tsx";
export type { ContributionBoundaryProps } from "./boundary.tsx";
export { useContributionOwner } from "./owner-context.ts";
export {
    CONSECUTIVE_FAILURE_LIMIT,
    createContainment,
    type Containment,
    type ContainmentLog,
    type ContainmentOptions,
} from "./containment.ts";
export {
    containBackgroundService,
    containContextMenuItem,
    containDataSourceSection,
    containDetailsEditForm,
    containDetailsHeader,
    containDetailsInfoSection,
    containDetailsCoordinateRow,
    containFilterField,
    containPanel,
    containPickResponse,
    containPipeline,
    containElementMapper,
    containTool,
    CONTAINED_MEMBERS,
    toolOrigin,
    toolbarItemOrigin,
    type ToolPhase,
} from "./kinds.ts";
