// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { NATIVE_OWNER_IDS } from "./native-owner-ids.ts";
import { MANIFEST_RULES, validateManifest } from "./manifest.ts";
import { MANIFEST_FIXTURES, VALID_MANIFEST } from "./manifest-fixtures.ts";

const manifest = { id: "acme.heatmap", name: "Heat map", version: "1.0.0" };

describe("validateManifest", () => {
    it("accepts a well-formed manifest", () => {
        expect(validateManifest(manifest, NATIVE_OWNER_IDS)).toEqual([]);
    });

    it("reports every problem, not the first", () => {
        expect(
            validateManifest({ ...manifest, id: "Acme", name: "" }, NATIVE_OWNER_IDS).map(
                (p) => p.rule,
            ),
        ).toEqual(["manifest.id-malformed", "manifest.name-missing"]);
    });

    it("refuses a native plugin's owner id", () => {
        expect(
            validateManifest({ ...manifest, id: NATIVE_OWNER_IDS[0] }, NATIVE_OWNER_IDS).map(
                (p) => p.rule,
            ),
        ).toEqual(["manifest.id-reserved"]);
    });
});

describe("a manifest's legacy type claims", () => {
    const heldBy = (owners: Record<string, string>) => (type: string) => owners[type];

    it("accepts legacy names nobody holds, or the plugin itself holds", () => {
        expect(
            validateManifest(
                { ...manifest, legacyTypes: ["graphic", "symbol"] },
                [],
                heldBy({ symbol: "acme.heatmap" }),
            ),
        ).toEqual([]);
    });

    it("refuses a name that is not a legacy name, a repeat, and a list that is not one", () => {
        const rules = (legacyTypes: unknown) =>
            validateManifest({ ...manifest, legacyTypes } as typeof manifest, []).map(
                ({ message }) => message,
            );
        expect(rules(["acme"])).toEqual(['manifest.legacyTypes: "acme" is not a legacy type name']);
        expect(rules(["symbol", "symbol"])).toEqual([
            'manifest.legacyTypes: "symbol" is listed twice',
        ]);
        expect(rules("symbol")).toEqual(["manifest.legacyTypes is not a list"]);
    });

    it("refuses a name another owner holds, naming the holder", () => {
        expect(
            validateManifest(
                { ...manifest, legacyTypes: ["point"] },
                [],
                heldBy({ point: "opencop.shapes" }),
            ).map(({ message }) => message),
        ).toEqual(['manifest.legacyTypes: "point" is held by "opencop.shapes"']);
    });
});

describe("the manifest fixtures", () => {
    it("the valid manifest breaks no rule", () => {
        expect(validateManifest(VALID_MANIFEST, [])).toEqual([]);
    });

    it.each(MANIFEST_FIXTURES.map((fixture) => [fixture.rule, fixture] as const))(
        "%s breaks exactly its rule",
        (rule, fixture) => {
            const owners = fixture.legacyTypeOwners ?? {};
            expect(
                validateManifest(fixture.manifest, fixture.reservedOwnerIds ?? [], (type) =>
                    Object.hasOwn(owners, type) ? owners[type] : undefined,
                ).map((p) => p.rule),
            ).toEqual([rule]);
        },
    );

    it("has a fixture for every rule", () => {
        const covered = new Set(MANIFEST_FIXTURES.map((fixture) => fixture.rule));
        expect(MANIFEST_RULES.filter((rule) => !covered.has(rule))).toEqual([]);
    });
});
