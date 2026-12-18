// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { CONTRIBUTION_RULES, PROBLEM_KINDS } from "./problem.ts";
import { validateContributionSet } from "./validators.ts";
import { createContributionRecorder } from "./recorder.ts";

const PLUGIN_ID = "acme.test-plugin";

/** Only the plugin's own bundles resolve. */
const ENVIRONMENT = { translationExists: () => false };

// Deliberately malformed: these drive the runtime checks a plugin built without the
// protocol's types reaches.
const tool = (overrides: Record<string, unknown> = {}) =>
    ({
        id: "t",
        produces: { store: "elements", type: "thing" },
        draw: { grammar: { bind: () => [], hints: () => [], create: () => null } },
        ...overrides,
    }) as never;

const mapper = (overrides: Record<string, unknown> = {}) =>
    ({ type: "test-type", map: () => [], ...overrides }) as never;

describe("validateContributionSet", () => {
    it("accepts contributions that break no rule", () => {
        expect(validateContributionSet({ tools: [tool()] }, PLUGIN_ID, ENVIRONMENT)).toEqual([]);
    });

    it("reports every problem in one item, each with its rule and the item's id", () => {
        const problems = validateContributionSet(
            { tools: [tool({ draw: { grammar: { hints: () => [] } }, editor: "panel" })] },
            PLUGIN_ID,
            ENVIRONMENT,
        );

        expect(problems).toEqual([
            {
                rule: "tools.grammar-member-missing",
                kind: "tools",
                id: "t",
                severity: "error",
                message: 'tool "t" draw.grammar.bind missing',
            },
            {
                rule: "tools.grammar-member-missing",
                kind: "tools",
                id: "t",
                severity: "error",
                message: 'tool "t" draw.grammar.create missing',
            },
            {
                rule: "tools.editor-not-component",
                kind: "tools",
                id: "t",
                severity: "error",
                message: 'tool "t" editor is not a component',
            },
        ]);
    });

    it("stops at an item with no identity, since nothing after could name it", () => {
        const problems = validateContributionSet(
            { tools: [tool({ id: "", draw: undefined })] },
            PLUGIN_ID,
            ENVIRONMENT,
        );

        expect(problems.map((p) => p.rule)).toEqual(["tools.id-missing"]);
    });

    it("reports a duplicate once rather than repeating the first registration's problems", () => {
        const problems = validateContributionSet(
            {
                elementMappers: [
                    mapper({ preview: "thumbnail" }),
                    mapper({ preview: "thumbnail" }),
                ],
            },
            PLUGIN_ID,
            ENVIRONMENT,
        );

        expect(
            problems.filter((p) => p.rule === "elementMappers.preview-not-function"),
        ).toHaveLength(1);
        expect(problems.filter((p) => p.rule === "elementMappers.duplicate")).toHaveLength(1);
    });

    it("reports problems from every kind together", () => {
        const problems = validateContributionSet(
            {
                tools: [tool({ draw: undefined })],
                translations: [{ namespace: "", resources: {} }],
            },
            PLUGIN_ID,
            ENVIRONMENT,
        );

        expect(problems.map((p) => p.rule)).toEqual([
            "tools.grammar-missing",
            "translations.namespace-missing",
        ]);
    });

    it("refuses a namespace the plugin contributes twice before anything registers", () => {
        const bundle = { namespace: PLUGIN_ID, resources: { en: { label: "Label" } } };

        const problems = validateContributionSet(
            { translations: [bundle, bundle] },
            PLUGIN_ID,
            ENVIRONMENT,
        );

        expect(problems).toEqual([
            {
                rule: "translations.namespace-held",
                kind: "translations",
                id: PLUGIN_ID,
                severity: "error",
                message: `translations "${PLUGIN_ID}" contributed twice`,
            },
        ]);
    });
});

describe("CONTRIBUTION_RULES", () => {
    it("names each rule once, under its kind", () => {
        const kinds: readonly string[] = PROBLEM_KINDS;
        expect(new Set(CONTRIBUTION_RULES).size).toBe(CONTRIBUTION_RULES.length);
        for (const rule of CONTRIBUTION_RULES) expect(kinds).toContain(rule.split(".")[0]);
    });
});

describe("createContributionRecorder", () => {
    it("records registrations instead of applying them", () => {
        const recorder = createContributionRecorder();

        recorder.ctx.registerTool(tool());

        expect(recorder.contributes.tools).toHaveLength(1);
    });
});
