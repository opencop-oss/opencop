// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it, vi } from "vitest";
import Logger from "js-logger";
import type { DataSourceSectionContribution } from "@opencop/contributions";
import { ContributionRefusal } from "@opencop/contributions/host";
import { render, screen } from "~/test";
import { pluginOwner } from "./contribution-guard";
import { getDataSourceSectionEntries, registerDataSourceSection } from "~/test/registries";
import { testHost } from "~/test/host";

const OWNER = pluginOwner("acme.plugin");
const disposers: Array<() => void> = [];

afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    vi.restoreAllMocks();
});

function section(
    overrides: Partial<DataSourceSectionContribution> = {},
): DataSourceSectionContribution {
    return {
        id: "section",
        integrationId: "acme-integration",
        extensionId: "acme-extension",
        // Any key the host resolves.
        labelKey: "dataSources.settingsTitle",
        icon: () => <svg />,
        Component: () => <p data-testid="section-body" />,
        ...overrides,
    };
}

const register = (item: DataSourceSectionContribution) => {
    disposers.push(registerDataSourceSection(OWNER, item));
};

describe("the data source section registry", () => {
    it("refuses a malformed section, naming the rule", () => {
        try {
            registerDataSourceSection(OWNER, section({ labelKey: "acme.plugin:nowhere" }));
            expect.unreachable();
        } catch (error) {
            expect(error).toBeInstanceOf(ContributionRefusal);
            expect((error as ContributionRefusal).problems.map((problem) => problem.rule)).toEqual([
                "dataSourceSections.label-key-unresolved",
            ]);
        }
    });

    it("refuses an id its owner already holds", () => {
        register(section());
        expect(() => registerDataSourceSection(OWNER, section())).toThrow(
            /"acme.plugin:section" is already held by "acme.plugin"/,
        );
    });

    it("lays several owners' sections out owner by owner (plugins by id), each in its own order", () => {
        register(section({ id: "late" }));
        register(section({ id: "first", placement: { order: 1 } }));
        disposers.push(
            registerDataSourceSection(
                pluginOwner("zeta.plugin"),
                section({ id: "second", placement: { order: 2 } }),
            ),
        );
        expect(
            testHost()
                .registries.dataSourceSections.forIntegration("acme-integration")
                .map(({ id }) => id),
        ).toEqual(["acme.plugin:first", "acme.plugin:late", "zeta.plugin:second"]);
        expect(testHost().registries.dataSourceSections.forIntegration("other")).toEqual([]);
    });

    it("contains a section that throws: it renders nothing in its place", () => {
        vi.spyOn(Logger.get("plugins"), "error").mockImplementation(() => {});
        register(
            section({
                Component: () => {
                    throw new Error("boom");
                },
            }),
        );
        const [{ Component }] =
            testHost().registries.dataSourceSections.forIntegration("acme-integration");
        render(
            <>
                <Component sourceId="s" operations={[]} invoke={vi.fn()} />
                <p data-testid="sibling" />
            </>,
        );
        expect(screen.getByTestId("sibling")).toBeInTheDocument();
    });

    it("removes exactly the entry its disposer was returned for, and notifies", () => {
        const listener = vi.fn();
        const unsubscribe = testHost().registries.dataSourceSections.subscribe(listener);
        const dispose = registerDataSourceSection(OWNER, section());
        expect(getDataSourceSectionEntries()).toHaveLength(1);
        dispose();
        unsubscribe();
        expect(getDataSourceSectionEntries()).toEqual([]);
        expect(listener).toHaveBeenCalledTimes(2);
    });
});
