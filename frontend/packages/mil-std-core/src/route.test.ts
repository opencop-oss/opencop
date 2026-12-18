// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { createStandard } from "./mil-sym-ts";
import { createRouter } from "./route";
import {
    ACTION_POINT,
    CYBER_10,
    FRIEND_INFANTRY,
    GARBAGE,
    HEADER,
    LINE_OF_CONTACT,
    UNKNOWN,
} from "./test-fixtures";

/** A METOC point: mil-sym-ts draws it, milsymbol has no symbol for it. */
const WEATHER_POINT = "11034500001101000000";
/** The same infantry unit at each version digit. */
const at = (digits: string) => `${digits}${FRIEND_INFANTRY.slice(2)}`;

const router = createRouter(createStandard());
const library = (code: string) => router.route(code)?.library ?? null;

// One case per numbered rule in `createRouter`'s doc-comment.
describe("route", () => {
    it("1. has no route for a code of neither family, or digits no edition uses", () => {
        expect(router.route(GARBAGE)).toBeNull();
        expect(router.route("")).toBeNull();
        expect(router.route(at("00"))).toBeNull();
        expect(router.route(at("99"))).toBeNull();
    });

    it("2. has no route for a catalog header, though milsymbol accepts some", () => {
        expect(router.route(HEADER)).toBeNull();
        expect(router.route("11032500001310000000")).toBeNull();
    });

    it("3. draws a version 12 code with milsymbol, with the facts of its 11 code", () => {
        const route = router.route(at("12"));
        expect(route?.library).toBe("milsymbol");
        expect(route?.facts?.code.slice(0, 2)).toBe("11");
        expect(router.route("12034500001101000000")).toBeNull(); // milsymbol lacks it
    });

    it("4. draws a multipoint graphic with mil-sym-ts, though milsymbol accepts some", () => {
        expect(router.route(LINE_OF_CONTACT)).toMatchObject({
            library: "mil-sym-ts",
            facts: { multiPoint: true },
        });
    });

    it("5. draws with milsymbol every code it accepts", () => {
        for (const code of [FRIEND_INFANTRY, at("10"), at("13"), at("15"), ACTION_POINT])
            expect(library(code)).toBe("milsymbol");
        expect(library(`${FRIEND_INFANTRY}0000000000`)).toBe("milsymbol");
    });

    it("6. draws with mil-sym-ts a code it knows and milsymbol lacks", () => {
        expect(library(WEATHER_POINT)).toBe("mil-sym-ts");
    });

    it("7. has no route for a code neither library has", () => {
        expect(router.route(UNKNOWN)).toBeNull();
    });

    it("keeps the standard's 10 → 11 fallback for the facts", () => {
        expect(router.route(CYBER_10)?.facts?.code.slice(0, 2)).toBe("11");
    });

    it("returns the same route for the same code", () => {
        expect(router.route(FRIEND_INFANTRY)).toBe(router.route(FRIEND_INFANTRY));
    });
});

describe("route with a 2525C conversion", () => {
    const converting = createRouter(
        createStandard({
            // The symbols plugin converts with the library's own table; a fixed stand-in here.
            prepare: (code) => (code.toLowerCase() === "sfgpuci--------" ? FRIEND_INFANTRY : code),
        }),
    );

    it("draws a converted letter code with milsymbol, as stored, with the 2525D facts", () => {
        expect(converting.route("sfgpuci--------")).toMatchObject({
            library: "milsymbol",
            facts: { code: FRIEND_INFANTRY },
        });
    });

    it("draws a letter code with no 2525D row with milsymbol, with no facts", () => {
        expect(converting.route("sfsp-----------")).toEqual({ library: "milsymbol", facts: null });
    });
});
