// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Logger from "js-logger";
import { noop } from "lodash";
import type { BackgroundServiceContribution } from "@opencop/contributions";
import { act, render, screen } from "~/test";
import { nativeOwner } from "./contribution-guard";

import { BackgroundServiceOutlet } from "./BackgroundServiceOutlet";
import { testHost } from "~/test/host";

const disposers: (() => void)[] = [];
const register = (service: BackgroundServiceContribution) => {
    const remove = testHost().registries.backgroundServices.register(
        nativeOwner("opencop.test"),
        service,
    );
    disposers.push(remove);
    return remove;
};

/** A service that shows its id, so the test can see it mounted. */
const visible = (id: string): BackgroundServiceContribution => ({
    id,
    Component: () => <span>{id}</span>,
});

let logError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
    logError = vi.spyOn(Logger.get("plugins"), "error").mockImplementation(() => undefined);
});
afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    vi.restoreAllMocks();
});

describe("BackgroundServiceOutlet", () => {
    it("mounts a service registered before it or after it, and unmounts one removed", () => {
        register(visible("first"));
        render(<BackgroundServiceOutlet />);
        expect(screen.getByText("first")).toBeInTheDocument();

        let remove = noop;
        act(() => {
            remove = register(visible("second"));
        });
        expect(screen.getByText("second")).toBeInTheDocument();

        act(remove);
        expect(screen.queryByText("second")).not.toBeInTheDocument();
        expect(screen.getByText("first")).toBeInTheDocument();
    });

    it.each([
        [
            "rendering",
            () => {
                throw new Error("broke");
            },
        ],
        [
            "an effect",
            () => {
                useEffect(() => {
                    throw new Error("broke");
                }, []);
                return null;
            },
        ],
    ])("keeps a healthy service running when another throws while %s", (_, Broken) => {
        vi.spyOn(console, "error").mockImplementation(() => undefined);
        register({ id: "broken", Component: Broken });
        register(visible("healthy"));

        render(<BackgroundServiceOutlet />);

        expect(screen.getByText("healthy")).toBeInTheDocument();
        expect(logError).toHaveBeenCalled();
        expect(String(logError.mock.calls[0][0])).toContain("broken");
    });

    it("refuses a second service under a held id", () => {
        register(visible("only"));

        expect(() => register(visible("only"))).toThrow(/"opencop.test:only" is already held/);
    });
});
