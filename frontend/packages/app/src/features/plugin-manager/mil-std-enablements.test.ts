// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it, onTestFinished } from "vitest";
import { producedElementType } from "@opencop/tools";

import { installPlugins } from "~/test/plugins";
import { getAllTools, getRegisteredFilterFields, mapperFor } from "~/test/registries";

/**
 * The MIL-STD capability is split across independent plugins that share only
 * `@opencop/mil-std-core`: `opencop.mil-symbols` owns the `symbol` element type, its tool and
 * the SIDC filter fields, and contributes nothing for `graphic`, which another plugin owns. A
 * deployment enables any of them, and each contributes exactly its own parts. Host tests use
 * open plugins only; each MIL-STD plugin's own tests check what it contributes alone.
 */

/** What the MIL-STD plugins contribute, read as the host's registries hold it. */
function milStdContributions() {
    const tools = getAllTools().map((tool) => producedElementType(tool.produces));
    return {
        symbolMapper: mapperFor("symbol") !== undefined,
        graphicMapper: mapperFor("graphic") !== undefined,
        symbolTool: tools.includes("symbol"),
        graphicTool: tools.includes("graphic"),
        filterFields: getRegisteredFilterFields()
            .map((field) => field.id)
            .filter((id) => id.startsWith("opencop.mil-")),
    };
}

const SIDC_FIELDS = [
    "opencop.mil-symbols:sidc",
    "opencop.mil-symbols:standardIdentity",
    "opencop.mil-symbols:symbol",
    "opencop.mil-symbols:symbolSet",
];

describe("MIL-STD enablement combinations", () => {
    it.each([
        {
            enabled: ["opencop.mil-symbols"],
            expected: {
                symbolMapper: true,
                graphicMapper: false,
                symbolTool: true,
                graphicTool: false,
                filterFields: SIDC_FIELDS,
            },
        },
        {
            enabled: [],
            expected: {
                symbolMapper: false,
                graphicMapper: false,
                symbolTool: false,
                graphicTool: false,
                filterFields: [],
            },
        },
    ])("enabling $enabled contributes exactly its plugins' parts", ({ enabled, expected }) => {
        onTestFinished(installPlugins(enabled));

        const contributed = milStdContributions();
        expect({ ...contributed, filterFields: [...contributed.filterFields].sort() }).toEqual(
            expected,
        );
    });
});
