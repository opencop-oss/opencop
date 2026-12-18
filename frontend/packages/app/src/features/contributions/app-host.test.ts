// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { noop } from "lodash";
import { afterEach, describe, expect, it } from "vitest";
import type { AppMetadata } from "@opencop/api";
import { appMetadataQueries } from "~/features/admin/app-metadata.queries";
import { queryClient } from "~/queryClient";

import { nativeOwner } from "./contribution-guard";
import { testHost } from "~/test/host";

const setFeature = (name: string, enabled: boolean) =>
    queryClient.setQueryData(appMetadataQueries.detail().queryKey, {
        features: [{ name, enabled }],
    } as unknown as AppMetadata);
const setWatchbox = (enabled: boolean) => setFeature("watchbox", enabled);

const serviceIds = () =>
    testHost()
        .registries.backgroundServices.getEntries()
        .map(({ service }) => service.id);

afterEach(() => queryClient.removeQueries({ queryKey: appMetadataQueries.detail().queryKey }));

describe("appHost", () => {
    it("refuses a gate on a feature this build does not declare", () => {
        const ctx = testHost().contextFor(nativeOwner("opencop.test"));

        expect(() => ctx.whileAvailable("undeclared", noop)).toThrow(
            /"undeclared" is not a runtime feature this build declares/,
        );
    });

    it("opens a gate on a declared frontend flag as well as a backend feature", () => {
        setFeature("rtsp", true);
        const ctx = testHost().contextFor(nativeOwner("opencop.test"));
        const close = ctx.whileAvailable("rtsp", (gated) => {
            gated.registerBackgroundService({ id: "flag-probe", Component: () => null });
        });
        expect(serviceIds()).toContain("opencop.test:flag-probe");

        setFeature("rtsp", false);
        expect(serviceIds()).not.toContain("opencop.test:flag-probe");
        close();
    });

    it("opens and closes a gate as the caller's app metadata reports its feature", () => {
        setWatchbox(true);
        const ctx = testHost().contextFor(nativeOwner("opencop.test"));
        const close = ctx.whileAvailable("watchbox", (gated) => {
            gated.registerBackgroundService({ id: "gated-probe", Component: () => null });
        });
        expect(serviceIds()).toContain("opencop.test:gated-probe");

        setWatchbox(false);
        expect(serviceIds()).not.toContain("opencop.test:gated-probe");

        setWatchbox(true);
        expect(serviceIds()).toContain("opencop.test:gated-probe");

        close();
        expect(serviceIds()).not.toContain("opencop.test:gated-probe");
        expect(
            queryClient
                .getQueryCache()
                .find({ queryKey: appMetadataQueries.detail().queryKey })
                ?.getObserversCount(),
        ).toBe(0);
    });
});
