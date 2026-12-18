// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import * as chakra from "@chakra-ui/react";
import * as ts from "typescript";
import { describe, expect, it } from "vitest";
import * as barrel from "./index.ts";
import barrelSource from "./index.ts?raw";

// Contract: no name the barrel exports may equal a name @chakra-ui/react exports. A collision
// forces an alias at every call site that imports both, so the kit takes the Oc prefix instead.
// Limit: types are erased at runtime, so this cannot see a barrel type that shares a name with a
// Chakra type; only the Chakra value namespace is compared. Type names come from the barrel's
// `export type { … }` and `export { type … }` lists, so the barrel may hold nothing else: a type
// declared inline or reached through `export *` would hide its name, and the parser rejects both.

/** Names a `export type { … }` or `export { type … }` line in the source exports. */
function typeOnlyExportNames(source: string): string[] {
    const file = ts.createSourceFile("index.ts", source, ts.ScriptTarget.Latest, true);
    const names: string[] = [];
    for (const statement of file.statements) {
        if (
            !ts.isExportDeclaration(statement) ||
            !statement.exportClause ||
            !ts.isNamedExports(statement.exportClause)
        ) {
            const line = file.getLineAndCharacterOfPosition(statement.getStart()).line + 1;
            throw new Error(
                `index.ts:${line}: the barrel may hold only \`export { … }\` and \`export type { … }\` ` +
                    "lists of names, so every name is visible to this test. List each name instead of " +
                    "`export *`, and re-export a type from its file instead of declaring it here.",
            );
        }
        for (const element of statement.exportClause.elements) {
            if (statement.isTypeOnly || element.isTypeOnly) names.push(element.name.text);
        }
    }
    return names;
}

/** Barrel names (runtime and type-only) that are also keys of the Chakra namespace, sorted. */
function findChakraCollisions(barrelNames: readonly string[], chakraNames: readonly string[]) {
    const chakraSet = new Set(chakraNames);
    return [...new Set(barrelNames)].filter((name) => chakraSet.has(name)).sort();
}

describe("@opencop/ui barrel names", () => {
    it("exports no name that @chakra-ui/react also exports", () => {
        const runtimeNames = Object.keys(barrel);
        const typeNames = typeOnlyExportNames(barrelSource);
        const chakraNames = Object.keys(chakra);

        // An empty source would make the comparison below pass without comparing anything.
        expect(runtimeNames.length, "the barrel namespace is empty").toBeGreaterThan(0);
        expect(typeNames.length, "index.ts?raw has no type-only exports").toBeGreaterThan(0);
        expect(chakraNames.length, "the @chakra-ui/react namespace is empty").toBeGreaterThan(0);

        const collisions = findChakraCollisions([...runtimeNames, ...typeNames], chakraNames);

        expect(
            collisions,
            `Barrel exports collide with @chakra-ui/react: ${collisions.join(", ")}. ` +
                "Rename each with the Oc prefix (for example Tooltip -> OcTooltip). " +
                "See docs/best-practices/ui-package/named-components.md.",
        ).toEqual([]);
    });

    it("reports a collision for a runtime name and for a type-only name", () => {
        const typeOnlySource = `
            export type { OcTooltipProps, Stat } from "./a.ts";
            export { type Breadcrumbs, OcTabSelect } from "./b.ts";
        `;
        const barrelNames = [...typeOnlyExportNames(typeOnlySource), "Tooltip", "OcSelect"];
        const chakraNames = ["Tooltip", "Stat", "Breadcrumbs", "Select"];

        expect(findChakraCollisions(barrelNames, chakraNames)).toEqual([
            "Breadcrumbs",
            "Stat",
            "Tooltip",
        ]);
    });

    it("rejects every barrel form that would hide a type name from the parser", () => {
        const hidingForms = [
            `export * from "./a.ts";`,
            `export type * from "./a.ts";`,
            `export * as ns from "./a.ts";`,
            `export type * as ns from "./a.ts";`,
            `export type Tooltip = string;`,
            `export interface Square {}`,
            `export declare namespace Group {}`,
            `export default interface Stat {}`,
        ];

        for (const source of hidingForms) {
            expect(() => typeOnlyExportNames(source), source).toThrow(/index\.ts:1:/);
        }
    });

    it("reports nothing when no name collides", () => {
        expect(findChakraCollisions(["OcTooltip", "OcTooltipProps"], ["Tooltip"])).toEqual([]);
    });
});
