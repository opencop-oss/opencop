// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { isHostInternal, isPackageSpecifier, packageOf, refusalFor } from "./provided";

const PROVIDED = [
    "react",
    "react/jsx-runtime",
    "@chakra-ui/react",
    "@opencop/ui",
    "@opencop/contributions/plugin",
];

describe("a plugin's imports", () => {
    it("are provided exactly as the release lists them", () => {
        for (const spec of PROVIDED) expect(refusalFor(spec, PROVIDED)).toBeNull();
    });

    it("are bundled when no rule covers them", () => {
        expect(refusalFor("date-fns", PROVIDED)).toBeNull();
        expect(refusalFor("lodash/debounce", PROVIDED)).toBeNull();
    });

    it.each([
        "@deck.gl/core",
        "@luma.gl/engine",
        "@opencop/api",
        "@opencop/plugin-sdk/testing",
        "@opencop/contributions/host",
    ])("may not be the host-internal %s", (spec) =>
        expect(refusalFor(spec, PROVIDED)).toMatch(/only the OpenCOP host may use/),
    );

    it("may not be an unprovided entry of a provided package", () => {
        expect(refusalFor("@chakra-ui/react/stack", PROVIDED)).toMatch(
            /does not provide; import it from a provided entry of @chakra-ui\/react/,
        );
    });

    it("are host-internal by one rule, whatever a provided list says", () => {
        expect(
            ["@deck.gl/core", "@opencop/contributions/host", "@opencop/api/client"].map(
                isHostInternal,
            ),
        ).toEqual([true, true, true]);
        expect(
            ["@opencop/contributions", "@opencop/contributions/plugin", "react"].map(
                isHostInternal,
            ),
        ).toEqual([false, false, false]);
    });
});

describe("specifiers", () => {
    it("tell packages from paths, URLs and virtual modules", () => {
        expect(["react", "@scope/name/sub"].map(isPackageSpecifier)).toEqual([true, true]);
        expect(
            ["./a", "/abs", "\0virtual", "~/app", "node:fs", "https://x"].map(isPackageSpecifier),
        ).toEqual([false, false, false, false, false, false]);
    });

    it("name their package", () => {
        expect(packageOf("@scope/name/sub/path")).toBe("@scope/name");
        expect(packageOf("lodash/debounce")).toBe("lodash");
    });
});
