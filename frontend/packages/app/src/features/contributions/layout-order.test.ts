// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { afterEach, describe, expect, it } from "vitest";
import type { AppMetadata } from "@opencop/api";
import { contributionsIn } from "@opencop/contributions/host";
import { renderHook } from "~/test";
import { appMetadataQueries } from "~/features/admin/app-metadata.queries";
import { useVisiblePanels } from "~/features/mapbar/use-visible-panels.hook";
import { queryClient } from "~/queryClient";
import { installPlugins } from "~/test/plugins";

import { pluginOwner } from "./contribution-guard";
import { getTextSettings } from "~/test/registries";
import { testHost } from "~/test/host";

const OWNERS = [
    "opencop.shapes",
    "opencop.lasso",
    "opencop.media-icons",
    "opencop.measure",
    "opencop.watchbox",
    "opencop.mil-symbols",
    "opencop.textbox",
];

const setWatchbox = (enabled: boolean) =>
    queryClient.setQueryData(appMetadataQueries.detail().queryKey, {
        features: [{ name: "watchbox", enabled }],
    } as unknown as AppMetadata);

/** Every ordered list the installed owners contribute to, as ids. */
function orders() {
    const { details, toolbarItems } = testHost().registries;
    return {
        toolbar: toolbarItems
            .resolve()
            .map((entry) =>
                "host" in entry ? entry.host : "item" in entry ? entry.item.item.id : "|",
            ),
        textToggles: getTextSettings().map(({ type }) => type),
        mapbar: renderHook(() => useVisiblePanels()).result.current.map(({ id }) => id),
        information: details
            .resolveInfoSections("polygon")
            .map((entry) => ("host" in entry ? entry.host : "item" in entry ? entry.item.id : "")),
    };
}

afterEach(() => queryClient.removeQueries({ queryKey: appMetadataQueries.detail().queryKey }));

describe("ordered lists", () => {
    it("do not change with the order owners install in", () => {
        setWatchbox(true);
        let uninstall = installPlugins(OWNERS);
        const forward = orders();
        uninstall();

        uninstall = installPlugins([...OWNERS].reverse());
        const reversed = orders();
        uninstall();

        expect(reversed).toEqual(forward);
        expect(forward.textToggles).toEqual([
            "polygon",
            "rectangle",
            "ellipse",
            "circle",
            "arrow",
            "angle",
            "point",
            "line",
            "media-icon",
            "symbol",
        ]);
        expect(forward.toolbar).toEqual([
            "interact",
            "opencop.lasso:lassoTool",
            "opencop.measure:measureTool",
            "|",
            ...["point", "line", "arrow", "angle", "polygon", "circle", "rectangle"].map(
                (shape) => `opencop.shapes:${shape}Tool`,
            ),
            "opencop.mil-symbols:symbolTool",
            "opencop.textbox:textboxTool",
        ]);
        expect(forward.mapbar.slice(-2)).toEqual(["opencop.watchbox:watchbox", "settings"]);
        expect(forward.information.slice(2, 4)).toEqual(["coordinates", "opencop.shapes:summary"]);
    });

    it("place two plugins at one landmark by plugin id, whichever installs first", () => {
        const section = (ownerId: string) =>
            testHost()
                .contextFor(pluginOwner(ownerId))
                .registerDetailsInfoSection({
                    id: "notes",
                    type: "polygon",
                    Component: () => null,
                });
        const resolved = () =>
            contributionsIn(testHost().registries.details.resolveInfoSections("polygon")).map(
                ({ id }) => id,
            );

        let disposers = [section("zeta.plugin"), section("acme.plugin")];
        const zetaFirst = resolved();
        disposers.forEach((dispose) => dispose());
        disposers = [section("acme.plugin"), section("zeta.plugin")];
        const acmeFirst = resolved();
        disposers.forEach((dispose) => dispose());

        expect(zetaFirst).toEqual(["acme.plugin:notes", "zeta.plugin:notes"]);
        expect(acmeFirst).toEqual(zetaFirst);
    });
});
