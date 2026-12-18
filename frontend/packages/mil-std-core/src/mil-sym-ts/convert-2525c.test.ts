// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { isLetterCode } from "../sidc-version";
import { convert2525C } from "./convert-2525c";
import { FRIEND_INFANTRY } from "../test-fixtures";

describe("convert2525C", () => {
    it("converts a lowercase 2525C unit, as the backend writes TAK codes", () => {
        expect(convert2525C("sfgpuci--------")).toBe("110310000012110000000000000000");
    });

    it("pads a short 2525C graphic before it looks it up", () => {
        expect(convert2525C("GFGPGLB---")).toBe("110325000011010000000000000000");
    });

    it("keeps the affiliation of a 2525C graphic", () => {
        expect(convert2525C("ghgpglb--------")?.slice(2, 4)).toBe("06");
    });

    it("returns a numeric code as stored", () => {
        expect(convert2525C(FRIEND_INFANTRY)).toBe(FRIEND_INFANTRY);
    });

    it("returns null for a letter code the table cannot convert", () => {
        expect(convert2525C("sfgpzzzzzz-----")).toBeNull();
    });

    it("never throws for a letter code: a code it cannot convert gives null", () => {
        const codes = [
            ...[..."FHNUPASJKLGWMD*-"].map((a) => `S${a}GPUCI--------`),
            ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((s) => `${s}FGP------`),
            "sfgpuci---",
            "SFGPI-----H----",
            "SHGPI-----HB---",
            "SFGPUCI---**---",
            "SFGPUCI---MO-US",
            "SFSPNNR---NS---",
            "S*G*UCI---*****",
            "GFGPGLB----0000",
            "zzzzzzzzzzzzzzz",
        ];
        for (const code of codes) {
            expect(isLetterCode(code), code).toBe(true);
            expect(() => convert2525C(code), code).not.toThrow();
        }
    });
});
