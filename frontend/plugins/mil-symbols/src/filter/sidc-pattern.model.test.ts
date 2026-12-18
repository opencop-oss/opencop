// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { SIDC } from "@opencop/mil-std-core";
import {
    fromMask,
    isOpenPattern,
    isPositionAvailable,
    toMask,
    withPosition,
} from "./sidc-pattern.model";

describe("SIDC patterns", () => {
    const EVERY_POSITION = {
        context: "1",
        identity: "3",
        symbolSet: "10",
        status: "1",
        amplifier: "1",
        descriptor: "4",
        entity: "11",
        entityType: "22",
        entitySubType: "33",
        modifier1: "44",
        modifier2: "55",
    } as const;

    it("puts each position at its offset in the code", () => {
        // Spelled out, so a swapped offset fails here instead of round-tripping unnoticed.
        expect(toMask(EVERY_POSITION)).toBe("??13101?141122334455");
    });

    it("lays positions out as the SIDC parser reads them", () => {
        const parsed = SIDC.fromString(toMask(EVERY_POSITION).replaceAll("?", "0"));
        for (const [position, code] of Object.entries(EVERY_POSITION)) {
            expect(parsed[position as keyof typeof EVERY_POSITION]).toBe(code);
        }
    });

    it("spells a pattern as a 20-character mask, open positions as wildcards", () => {
        expect(toMask({ identity: "6", symbolSet: "10", entity: "12", entityType: "11" })).toBe(
            "???610????1211??????",
        );
        expect(toMask({})).toBe("????????????????????");
    });

    it("reads back the masks it writes", () => {
        const pattern = {
            context: "0",
            identity: "3",
            symbolSet: "01",
            status: "0",
            amplifier: "1",
            descriptor: "2",
            entity: "11",
            modifier1: "05",
        };
        expect(fromMask(toMask(pattern))).toEqual(pattern);
    });

    it("refuses masks the editor never writes", () => {
        // Wrong length.
        expect(fromMask("???610????1211")).toBeUndefined();
        // Fixed version digits.
        expect(fromMask("10?610????1211??????")).toBeUndefined();
        // Fixed HQ/TF/dummy.
        expect(fromMask("???610?1??1211??????")).toBeUndefined();
        // A position half open.
        expect(fromMask("???610????1?????????")).toBeUndefined();
        // A 2525C-shaped mask.
        expect(fromMask("S?G?UCI?????????????")).toBeUndefined();
        // An entity with no symbol set.
        expect(fromMask("??????????12????????")).toBeUndefined();
    });

    it("opens a position's dependents when it changes", () => {
        const infantry = { symbolSet: "10", entity: "12", entityType: "11", modifier1: "05" };

        expect(withPosition(infantry, "symbolSet", "11")).toEqual({ symbolSet: "11" });
        expect(withPosition(infantry, "entity", undefined)).toEqual({
            symbolSet: "10",
            modifier1: "05",
        });
        // Setting the same value keeps everything below it.
        expect(withPosition(infantry, "symbolSet", "10")).toEqual(infantry);
    });

    it("offers a position only once its parent is set", () => {
        expect(isPositionAvailable({}, "entity")).toBe(false);
        expect(isPositionAvailable({ symbolSet: "10" }, "entity")).toBe(true);
        expect(isPositionAvailable({}, "identity")).toBe(true);
    });

    it("knows a pattern that fixes nothing", () => {
        expect(isOpenPattern({})).toBe(true);
        expect(isOpenPattern({ identity: "6" })).toBe(false);
    });
});
