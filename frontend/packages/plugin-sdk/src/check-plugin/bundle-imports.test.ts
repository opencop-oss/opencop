// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { bundleImports } from "./bundle-imports";

describe("bundleImports", () => {
    it("reads static imports, side-effect imports, re-exports and import() of a literal", () => {
        const code = [
            'import{jsx as T}from"react/jsx-runtime";',
            'import*as R from"react";',
            'import d from "@opencop/ui";',
            "import'./style.css';",
            'export{a as b}from"@opencop/contributions";',
            'const m=()=>import("node:fs");',
        ].join("\n");
        expect(bundleImports(code)).toEqual([
            "react/jsx-runtime",
            "react",
            "@opencop/ui",
            "./style.css",
            "@opencop/contributions",
            "node:fs",
        ]);
    });

    it("does not read a string literal that ends in import as an import", () => {
        const code = [
            'mutationKey: [...Qk.batch(n), "archive", "import"],',
            '      label: u("acme:packages.import"),',
            'const pA = "/bucket/{slug}/import", pB = "/cache/{name}/import",',
            'waiting: "{{name}} attend toujours l\'import", waitingDetail: "x",',
            '      id: "import",',
            '      onClick: () => { a.importFromArchive(Se); }, flex: "1"',
        ].join("\n");
        expect(bundleImports(code)).toEqual([]);
    });

    it("does not read a member named import", () => {
        expect(bundleImports('x.import("react"); y.export{a}from"react"')).toEqual([]);
    });
});
