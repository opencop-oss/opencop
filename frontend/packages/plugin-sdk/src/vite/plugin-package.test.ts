// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { VALID_MANIFEST, validateManifest } from "@opencop/contributions/validation";
import {
    declaredIdOf,
    entryOf,
    isPluginId,
    leavesFolder,
    majorMinor,
    releaseOf,
} from "./plugin-package";

const IDS = [
    "acme.heatmap",
    "acme.geo.heat-map",
    "opencop.mil-symbols",
    "a1.b2",
    "acme",
    "-acme.x-",
    "acme.-x",
    "acme..x",
    "Acme.x",
    "acme:x.y",
    "acme.x.",
    "",
];

describe("a plugin package", () => {
    it("takes the same ids a manifest does", () => {
        for (const id of IDS) {
            const idProblems = validateManifest({ ...VALID_MANIFEST, id }, []).filter(({ rule }) =>
                rule.startsWith("manifest.id"),
            );
            expect({ id, valid: isPluginId(id) }).toEqual({ id, valid: idProblems.length === 0 });
        }
    });

    it("reads a field of the wrong type as absent", () => {
        expect(declaredIdOf({ opencop: "x" })).toBeUndefined();
        expect(declaredIdOf({ opencop: { plugin: "acme.x" } })).toBeUndefined();
        expect(declaredIdOf({ opencop: { plugin: { id: 7 } } })).toBe(7);
        expect(releaseOf({ peerDependencies: "x" })).toBeUndefined();
        expect(releaseOf({ peerDependencies: ["@opencop/contributions"] })).toBeUndefined();
        expect(releaseOf({ peerDependencies: { "@opencop/contributions": 0.7 } })).toBe(0.7);
        expect(isPluginId(7)).toBe(false);
        expect(entryOf(null)).toBeNull();
        expect(entryOf({ exports: ["./dist/index.js"] })).toBeNull();
        expect(entryOf({ exports: { ".": { default: 1 } } })).toBeNull();
    });

    it("reads major.minor of a version string only", () => {
        expect(majorMinor("0.7.0-dev")).toBe("0.7");
        expect(majorMinor("^0.7.3")).toBe("0.7");
        expect(majorMinor("12.10.1")).toBe("12.10");
        expect(majorMinor("next")).toBeNull();
        expect(majorMinor(0.7)).toBeNull();
        expect(majorMinor(undefined)).toBeNull();
    });

    it('reads the entry from a string, a "." string or a "." default; never the import condition', () => {
        expect(entryOf({ exports: "./dist/index.js" })).toBe("./dist/index.js");
        expect(entryOf({ exports: { ".": "./dist/a.js" } })).toBe("./dist/a.js");
        expect(entryOf({ exports: { ".": { default: "./dist/b.js" } } })).toBe("./dist/b.js");
        expect(entryOf({ exports: { ".": { import: "./dist/c.js" } } })).toBeNull();
    });

    it("finds an entry that leaves the plugin's folder", () => {
        expect(leavesFolder("../../bundled/textbox/x.js")).toBe(true);
        expect(leavesFolder("./dist/../../x.js")).toBe(true);
        expect(leavesFolder("..")).toBe(true);
        expect(leavesFolder("./dist/index.js")).toBe(false);
        expect(leavesFolder("./dist/..x/index.js")).toBe(false);
    });
});
