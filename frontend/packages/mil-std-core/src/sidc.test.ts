// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { SIDC, mergeStoredExtension } from "./sidc";

const UNIT = "11031000001211000000";

describe("SIDC", () => {
    it("round-trips a 20-digit code through its fields", () => {
        const sidc = SIDC.fromString(UNIT);

        expect(sidc.toString()).toBe(UNIT);
        expect([sidc.version, sidc.identity, sidc.symbolSet, sidc.entity]).toEqual([
            "11",
            "3",
            "10",
            "12",
        ]);
        expect(sidc.basicId).toBe("10121100");
    });

    it("stamps a new code 2525D change 1, a friendly land unit", () => {
        expect(new SIDC().toString()).toBe("11031000000000000000");
    });

    it("returns a new code from a with-method and leaves the original unchanged", () => {
        const sidc = SIDC.fromString(UNIT);

        expect(sidc.withIdentity("6").toString()).toBe("11061000001211000000");
        expect(sidc.toString()).toBe(UNIT);
    });

    it("clears what depends on a field when that field changes", () => {
        const sidc = SIDC.fromString("11031000001211010203");

        expect(sidc.withSymbolSet("15").toString()).toBe("11031500000000000000");
        expect(sidc.withEntity("13").toString()).toBe("11031000001300000203");
        expect(sidc.withEntityType("12").toString()).toBe("11031000001212000203");
    });
});

describe("mergeStoredExtension", () => {
    /** A 2525E change 1 infantry unit with an installation frame (23 = 5) in country 840. */
    const STORED = "150310000012110000000050000840";
    const changed = (code: string) => mergeStoredExtension(SIDC.fromString(code), STORED);

    it("gives the edited 20 digits for a code with no positions 21-30", () => {
        const next = SIDC.fromString(UNIT);

        expect(mergeStoredExtension(next, "11061000001211000000")).toBe(UNIT);
        expect(mergeStoredExtension(next, "sfgpuci--------")).toBe(UNIT);
        expect(mergeStoredExtension(next, undefined)).toBe(UNIT);
    });

    it("keeps positions 21-30 when the edit leaves the symbol set and modifiers alone", () => {
        expect(changed("15061000001211000000")).toBe("150610000012110000000050000840");
    });

    it("drops the frame shape but keeps the country when the symbol set changes", () => {
        expect(changed("15031500001101000000")).toBe("150315000011010000000000000840");
    });

    it("drops the frame shape when the version changes", () => {
        expect(changed("11031000001211000000")).toBe("110310000012110000000000000840");
    });

    it("keeps a common-modifier identifier only while its sector modifier is unchanged", () => {
        const stored = "150310000012110001021250000840";
        const next = (code: string) => mergeStoredExtension(SIDC.fromString(code), stored);

        expect(next("15031000001211000103")).toBe("150310000012110001031050000840");
        expect(next("15031000001211000302")).toBe("150310000012110003020250000840");
    });

    it("keeps a hexadecimal frame shape", () => {
        const stored = "1503300000120000000000A0000840";

        expect(mergeStoredExtension(SIDC.fromString("15063000001200000000"), stored)).toBe(
            "1506300000120000000000A0000840",
        );
    });
});
