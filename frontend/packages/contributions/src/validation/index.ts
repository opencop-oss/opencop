// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

export type { Contributions, ContributionKind } from "./contributions.ts";
export { createContributionRecorder, isRegisterMethod } from "./recorder.ts";
export type {
    CommitTarget,
    ContributionRecorder,
    GateCommit,
    RecorderOptions,
} from "./recorder.ts";
export { CONTRIBUTION_RULES, errorsOf, formatProblem } from "./problem.ts";
export type { ContributionRule, Problem, ProblemKind } from "./problem.ts";
export {
    HOST_NAMESPACE,
    namesAString,
    PRIMARY_LANGUAGE,
    withContributedTranslations,
} from "./environment.ts";
export type { TranslationLookup, ValidationEnvironment } from "./environment.ts";
export { NATIVE_OWNER_IDS } from "./native-owner-ids.ts";
export {
    HOST_OWNER,
    NO_RESERVED_IDS,
    OWNER_SEPARATOR,
    ownerOfScopedId,
    RESERVED_STORE_IDS,
    resolveReference,
    scopedId,
} from "./scoped-ids.ts";
export {
    attributeFieldId,
    attributeNameOf,
    attributeNameOfId,
    attributePath,
    HOST_FILTER_FIELDS,
    isAttributeName,
} from "./filter-paths.ts";
export {
    validateBackgroundService,
    validateContextMenuItem,
    validateDataSourceSection,
    validateDetailsEditForm,
    validateDetailsHeader,
    validateDetailsInfoSection,
    validateDetailsCoordinateRow,
    validateElementMapper,
    validateElementType,
    validateFilterField,
    validatePanel,
    validatePickResponse,
    validatePipeline,
    validateTool,
    validateToolbarItem,
    validateTranslationIds,
    validateTranslationNamespace,
} from "./rules.ts";
export { contributionValidators, validateContributionSet } from "./validators.ts";
export { validateOwnReferences } from "./references.ts";
export type { HeldLookup, OwnSet } from "./references.ts";
export type { ContributionValidator } from "./validators.ts";
export {
    MANIFEST_RULES,
    STOPPING_MANIFEST_RULES,
    legacyTypesOf,
    validateManifest,
} from "./manifest.ts";
export type { ManifestProblem, ManifestRule } from "./manifest.ts";
export {
    CONTRIBUTION_FIXTURES,
    FIXTURE_PLUGIN_ID,
    FIXTURE_TRANSLATIONS,
    REFERENCED_CONTRIBUTIONS,
    VALID_CONTRIBUTIONS,
} from "./contribution-fixtures.ts";
export type { ContributionFixture } from "./contribution-fixtures.ts";
export { MANIFEST_FIXTURES, VALID_MANIFEST } from "./manifest-fixtures.ts";
export type { ManifestFixture } from "./manifest-fixtures.ts";
