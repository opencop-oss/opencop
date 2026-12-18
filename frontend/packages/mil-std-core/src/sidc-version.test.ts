// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { isLetterCode, readVersion } from "./sidc-version";

describe("readVersion", () => {
    it.each([
        ["a lowercase TAK code", "sfgpuci--------"],
        ["an uppercase 2525C code", "SFGPUCI--------"],
        ["a short form with trailing positions omitted", "SFGPUCI---"],
        ["a code with wildcards", "S*G*UCI--------"],
        ["a tactical graphic", "GFGPGPP--------"],
    ])("reads %s as 2525C", (_, code) => {
        expect(readVersion(code)).toEqual({ family: "letter", edition: "2525C" });
    });

    it.each([
        ["10", "APP-6D"],
        ["11", "2525D change 1"],
        ["12", "APP-6D change 2"],
        ["13", "2525E"],
        ["14", "APP-6E change 1"],
        ["15", "2525E change 1"],
        ["16", "APP-6E change 2"],
    ])("reads version digits %s as %s", (digits, edition) => {
        expect(readVersion(`${digits}031000001211000000`)).toEqual({
            family: "numeric",
            digits,
            edition,
        });
    });

    it("reads a 30-digit code by its first two digits", () => {
        expect(readVersion("110310000012110000000000000000")).toMatchObject({ digits: "11" });
    });

    it("keeps digits no edition uses, with no edition", () => {
        expect(readVersion("99031000001211000000")).toEqual({
            family: "numeric",
            digits: "99",
            edition: null,
        });
    });

    it.each([
        ["empty", ""],
        ["undefined", undefined],
        ["too short a numeric code", "1103100000"],
        ["25 digits", "1103100000121100000000000"],
        ["too short a letter code", "SFGPUCI"],
        ["a media-icon reference", "opencop:url:https://example.test/a.png"],
        ["digits in the letter positions", "1FGPUCI--------"],
    ])("reads %s as neither family", (_, code) => {
        expect(readVersion(code)).toBeNull();
    });
});

describe("isLetterCode", () => {
    it("is true for a 2525C code and false for a numeric one", () => {
        expect(isLetterCode("sfgpuci--------")).toBe(true);
        expect(isLetterCode("11031000001211000000")).toBe(false);
    });
});
