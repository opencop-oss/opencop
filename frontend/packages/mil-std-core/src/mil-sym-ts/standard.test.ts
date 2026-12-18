// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { MilStdIconRenderer } from "@armyc2.c5isr.renderer/mil-sym-ts-web";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createStandard, renderNotFoundIcon } from "./standard";
import {
    ACTION_POINT,
    CYBER_10,
    FRIEND_INFANTRY,
    FRIEND_INFANTRY_10,
    GARBAGE,
    HEADER,
    LINE_OF_CONTACT,
    UNKNOWN,
} from "../test-fixtures";

let standard = createStandard();
beforeEach(() => {
    standard = createStandard();
});
afterEach(() => vi.restoreAllMocks());

describe("resolveStandard", () => {
    it("keeps a code its own table knows", () => {
        expect(standard.resolveStandard(FRIEND_INFANTRY)?.code).toBe(FRIEND_INFANTRY);
        expect(standard.resolveStandard(FRIEND_INFANTRY_10)?.code).toBe(FRIEND_INFANTRY_10);
    });

    it("reads a 10 code missing from APP-6D as the same code in 11", () => {
        expect(standard.resolveStandard(CYBER_10)?.code).toBe(`11${CYBER_10.slice(2)}`);
    });

    it("does not fall back for any other version", () => {
        expect(standard.resolveStandard(`15${CYBER_10.slice(2)}`)?.code).toBe(
            `15${CYBER_10.slice(2)}`,
        );
        expect(standard.resolveStandard("16034600001101000000")).toBeNull(); // APP-6E has no set 46
        expect(standard.resolveStandard(`12${FRIEND_INFANTRY.slice(2)}`)).toBeNull();
    });

    it("is null for an unknown code, an empty code and garbage", () => {
        expect(standard.resolveStandard(UNKNOWN)).toBeNull();
        expect(standard.resolveStandard("")).toBeNull();
        expect(standard.resolveStandard(GARBAGE)).toBeNull();
    });

    it("reports each row's facts", () => {
        expect(standard.resolveStandard(FRIEND_INFANTRY)).toMatchObject({
            header: false,
            multiPoint: false,
            tacticalGraphic: false,
        });
        expect(standard.resolveStandard(ACTION_POINT)).toMatchObject({
            multiPoint: false,
            tacticalGraphic: true,
        });
        expect(standard.resolveStandard(LINE_OF_CONTACT)).toMatchObject({
            multiPoint: true,
            tacticalGraphic: true,
        });
        expect(standard.resolveStandard(HEADER)?.header).toBe(true);
    });

    it("looks up what `prepare` returns, and nothing when it returns null", () => {
        const prepared = createStandard({
            prepare: (sidc) => (sidc === "alias" ? FRIEND_INFANTRY : null),
        });

        expect(prepared.resolveStandard("alias")?.code).toBe(FRIEND_INFANTRY);
        expect(prepared.resolveStandard(FRIEND_INFANTRY)).toBeNull();
    });

    it("keeps each standard's cache its own", () => {
        const prepared = createStandard({ prepare: () => null });

        expect(standard.resolveStandard(FRIEND_INFANTRY)).not.toBeNull();
        expect(prepared.resolveStandard(FRIEND_INFANTRY)).toBeNull();
    });
});

describe("isMultiPoint", () => {
    it("is true for a line and false for a single-point code", () => {
        expect(standard.isMultiPoint(LINE_OF_CONTACT)).toBe(true);
        expect(standard.isMultiPoint(FRIEND_INFANTRY)).toBe(false);
        expect(standard.isMultiPoint(ACTION_POINT)).toBe(false);
    });

    it("is false, not a throw, for garbage", () => {
        expect(standard.isMultiPoint(GARBAGE)).toBe(false);
    });
});

describe("renderIcon", () => {
    it("draws a known code as a data URI with its size", () => {
        const icon = standard.renderIcon(FRIEND_INFANTRY);

        expect(icon?.url).toMatch(/^data:/);
        expect(icon?.width).toBeGreaterThan(0);
        expect(icon?.height).toBeGreaterThan(0);
    });

    it("is null for an unknown code and a header", () => {
        expect(standard.renderIcon(GARBAGE)).toBeNull();
        expect(standard.renderIcon(HEADER)).toBeNull();
    });

    it("renders a code once per frame size, then answers from its cache", () => {
        const renderSvg = vi.spyOn(MilStdIconRenderer.getInstance(), "RenderSVG");

        const first = standard.renderIcon(FRIEND_INFANTRY, 64);
        expect(standard.renderIcon(FRIEND_INFANTRY, 64)).toBe(first);
        expect(renderSvg).toHaveBeenCalledTimes(1);

        standard.renderIcon(FRIEND_INFANTRY, 100);
        expect(renderSvg).toHaveBeenCalledTimes(2);
    });

    it("draws a 10 code missing from APP-6D through its 11 row", () => {
        expect(standard.renderIcon(CYBER_10)).not.toBeNull();
    });
});

describe("getModifierKeys", () => {
    it("is empty for an unknown code", () => {
        expect(standard.getModifierKeys(GARBAGE)).toEqual([]);
    });

    it("lists a unit's echelon and headquarters keys, and neither for a control-measure point", () => {
        expect(standard.getModifierKeys(FRIEND_INFANTRY)).toEqual(
            expect.arrayContaining(["B_ECHELON", "S_HQ_STAFF_INDICATOR"]),
        );
        expect(standard.getModifierKeys(ACTION_POINT)).not.toContain("B_ECHELON");
        expect(standard.getModifierKeys(ACTION_POINT)).not.toContain("S_HQ_STAFF_INDICATOR");
    });
});

describe("renderNotFoundIcon", () => {
    it("draws the library's invalid-symbol glyph, the same object every time", () => {
        const icon = renderNotFoundIcon();

        expect(icon.url).toMatch(/^data:/);
        expect(renderNotFoundIcon()).toBe(icon);
    });
});
