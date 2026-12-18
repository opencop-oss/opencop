// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import Logger from "js-logger";
import type { PickResponseContribution } from "@opencop/contributions";
import {
    validateBackgroundService,
    validatePanel,
    validatePickResponse,
    validateContextMenuItem,
    validateDataSourceSection,
    validateDetailsEditForm,
    validateDetailsHeader,
    validateDetailsInfoSection,
    validateDetailsCoordinateRow,
    namesAString,
    validateElementMapper,
    validateElementType,
    validateFilterField,
    validatePipeline,
    validateTool,
    validateToolbarItem,
    type Problem,
    type ProblemKind,
} from "@opencop/contributions/validation";
import {
    CONTRIBUTION_FIXTURES,
    FIXTURE_TRANSLATIONS,
    VALID_CONTRIBUTIONS,
} from "@opencop/contributions/validation";
import { OWNER_COMPOSITION } from "@opencop/contributions/host";
import { i18n } from "~/i18n/config";
import { nativeOwner } from "./contribution-guard";
import {
    registerContextMenuItem,
    registerDataSourceSection,
    registerDetailsCoordinateRow,
    registerDetailsEditForm,
    registerDetailsHeader,
    registerDetailsInfoSection,
    registerElementMapper,
    registerFilterField,
    registerTool,
    registerToolbarItem,
} from "~/test/registries";
import { testHost } from "~/test/host";

/**
 * The app registries refuse a native contribution for exactly the shared rules a
 * plugin's test host reports — the fixtures every owner must meet, run through the
 * real registries. The plugin path's half is `plugin-manager/plugin-registrar.rules.test.ts`.
 */

/** The app host's legacy type owners, by name. */
const LEGACY_OWNERS = new Map<string, string>(Object.entries(OWNER_COMPOSITION.legacyTypeOwners));
const OWNER = nativeOwner("opencop.fixture");
// The app host's own meaning of "resolves": the key names a string.
const ENVIRONMENT = {
    translationExists: (key: string) => namesAString(i18n, key),
    legacyTypeOwner: (type: string) => LEGACY_OWNERS.get(type),
};

/** Each kind's registry, and the shared rule it applies. Translations are plugin-only. */
const REGISTRIES: Partial<
    Record<
        ProblemKind,
        { register: (item: never) => () => void; rules: (item: never) => Problem[] }
    >
> = {
    tools: {
        register: (item) => registerTool(item, OWNER),
        rules: (item) => validateTool(item, OWNER.ownerId),
    },
    toolbarItems: {
        // The valid item starts its owner's own tool, which must be registered first.
        register: (item) => {
            const tool = registerTool(VALID_CONTRIBUTIONS.tools as never, OWNER);
            try {
                const button = registerToolbarItem(OWNER, item);
                return () => {
                    button();
                    tool();
                };
            } catch (error) {
                tool();
                throw error;
            }
        },
        rules: (item) => validateToolbarItem(item, ENVIRONMENT),
    },
    elementTypes: {
        register: (item) => testHost().registries.elementTypes.register(OWNER, item),
        rules: (item) => validateElementType(item, OWNER.ownerId, ENVIRONMENT),
    },
    elementMappers: {
        register: (item) => registerElementMapper(OWNER, item),
        rules: (item) => validateElementMapper(item, ENVIRONMENT),
    },
    detailsHeaders: {
        register: (item) => registerDetailsHeader(OWNER, item),
        rules: validateDetailsHeader,
    },
    filterFields: {
        register: (item) => registerFilterField(OWNER, item),
        rules: (item) => validateFilterField(item, ENVIRONMENT),
    },
    pipelines: {
        register: (item) => testHost().registries.pipelines.register(OWNER, item),
        rules: validatePipeline,
    },
    dataSourceSections: {
        register: (item) => registerDataSourceSection(OWNER, item),
        rules: (item) => validateDataSourceSection(item, ENVIRONMENT),
    },
    detailsCoordinateRows: {
        register: (item) => registerDetailsCoordinateRow(OWNER, item),
        rules: validateDetailsCoordinateRow,
    },
    detailsEditForms: {
        register: (item) => registerDetailsEditForm(OWNER, item),
        rules: validateDetailsEditForm,
    },
    detailsInfoSections: {
        register: (item) => registerDetailsInfoSection(OWNER, item),
        rules: validateDetailsInfoSection,
    },
    backgroundServices: {
        register: (item) => testHost().registries.backgroundServices.register(OWNER, item),
        rules: validateBackgroundService,
    },
    panels: {
        register: (item) => testHost().registries.panels.register(OWNER, item),
        rules: (item) => validatePanel(item, ENVIRONMENT),
    },
    contextMenuItems: {
        register: (item) => registerContextMenuItem(OWNER, item),
        rules: validateContextMenuItem,
    },
    pickResponses: {
        register: ({ id, response }: PickResponseContribution) =>
            testHost().contextFor(OWNER).registerPickResponse(id, response),
        rules: validatePickResponse,
    },
};

const disposers: Array<() => void> = [];

beforeAll(() => {
    // As a native's strings would be: in the host's own instance.
    for (const [language, resources] of Object.entries(FIXTURE_TRANSLATIONS.resources))
        i18n.addResourceBundle(language, FIXTURE_TRANSLATIONS.namespace, resources);
});

afterAll(() => {
    for (const language of Object.keys(FIXTURE_TRANSLATIONS.resources))
        i18n.removeResourceBundle(language, FIXTURE_TRANSLATIONS.namespace);
});

afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    vi.restoreAllMocks();
});

describe("the app registries and the shared rules", () => {
    it.each(Object.keys(REGISTRIES))("accept the valid %s contribution", (kind) => {
        const registry = REGISTRIES[kind as ProblemKind]!;
        disposers.push(registry.register(VALID_CONTRIBUTIONS[kind as ProblemKind] as never));
    });

    it.each(
        CONTRIBUTION_FIXTURES.filter((fixture) => fixture.owners === "any").map(
            (fixture) => [fixture.rule, fixture] as const,
        ),
    )("refuse a native contribution breaking %s, with the rule's message", (_, fixture) => {
        vi.spyOn(Logger.get("plugins"), "error").mockImplementation(() => undefined);
        const registry = REGISTRIES[fixture.kind]!;
        const [item] = fixture.items;
        const problem = registry.rules(item as never).find((p) => p.rule === fixture.rule);

        expect(problem).toBeDefined();
        expect(() => disposers.push(registry.register(item as never))).toThrow(problem!.message);
    });
});
