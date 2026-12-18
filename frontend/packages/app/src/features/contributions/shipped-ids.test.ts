// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest";
import type { AppMetadata } from "@opencop/api";
import { appMetadataQueries } from "~/features/admin/app-metadata.queries";
import { queryClient } from "~/queryClient";
import { withPlugins } from "~/test/plugins";
import { testHost } from "~/test/host";

/**
 * The ids the host stores the shipped tools, toolbar items and mapbar panels under. Another
 * owner names one by its stored id (a toolbar item's or a panel's `toolId`, `<ownerId>:<id>`),
 * so it never changes once shipped: renaming one breaks every reference to it. A change to
 * this list is deliberate, never a side effect. A private plugin's ids are pinned by its own
 * tests, since host tests install open plugins only.
 */
const SHIPPED_TOOL_IDS = [
    "opencop.shapes:pointTool",
    "opencop.shapes:lineTool",
    "opencop.shapes:arrowTool",
    "opencop.shapes:angleTool",
    "opencop.shapes:polygonTool",
    "opencop.shapes:circleTool",
    "opencop.shapes:rectangleTool",
    "opencop.lasso:lassoTool",
    "opencop.measure:measureTool",
    "opencop.watchbox:watchboxTool",
    "opencop.mil-symbols:symbolTool",
    "opencop.textbox:textboxTool",
];
/** Every shipped tool has a button under its own id, but watchbox, which its panel starts. */
const SHIPPED_TOOLBAR_ITEM_IDS = SHIPPED_TOOL_IDS.filter(
    (id) => id !== "opencop.watchbox:watchboxTool",
);
const SHIPPED_PANEL_IDS = ["opencop.watchbox:watchbox"];

const setFeature = (name: string, enabled: boolean) =>
    queryClient.setQueryData(appMetadataQueries.detail().queryKey, {
        features: [{ name, enabled }],
    } as unknown as AppMetadata);

afterEach(() => queryClient.removeQueries({ queryKey: appMetadataQueries.detail().queryKey }));

describe("the shipped contribution ids", () => {
    withPlugins([
        "opencop.shapes",
        "opencop.lasso",
        "opencop.media-icons",
        "opencop.measure",
        "opencop.watchbox",
        "opencop.textbox",
        "opencop.mil-symbols",
    ]);

    it("are the checked-in list: a rename fails here and must update it on purpose", () => {
        setFeature("watchbox", true);

        expect(
            testHost()
                .registries.tools.getAll()
                .map(({ id }) => id)
                .sort(),
        ).toEqual([...SHIPPED_TOOL_IDS].sort());
        expect(
            testHost()
                .registries.toolbarItems.getEntries()
                .map(({ item }) => item.id)
                .sort(),
        ).toEqual([...SHIPPED_TOOLBAR_ITEM_IDS].sort());
        expect(
            testHost()
                .registries.panels.getEntries()
                .map(({ panel }) => panel.id),
        ).toEqual(SHIPPED_PANEL_IDS);
    });

    it("lay the toolbar out by owner precedence: natives first, then plugins by id", () => {
        const order = testHost()
            .registries.toolbarItems.resolve()
            .map((entry) =>
                "separator" in entry ? "|" : "host" in entry ? entry.host : entry.item.item.id,
            );

        expect(order).toEqual([
            "interact",
            "opencop.lasso:lassoTool",
            "opencop.measure:measureTool",
            "|",
            "opencop.shapes:pointTool",
            "opencop.shapes:lineTool",
            "opencop.shapes:arrowTool",
            "opencop.shapes:angleTool",
            "opencop.shapes:polygonTool",
            "opencop.shapes:circleTool",
            "opencop.shapes:rectangleTool",
            "opencop.mil-symbols:symbolTool",
            "opencop.textbox:textboxTool",
        ]);
    });
});
