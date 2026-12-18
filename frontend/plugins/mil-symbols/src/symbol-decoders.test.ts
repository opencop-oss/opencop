// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { Symbol } from "@opencop/elements";
import { SYMBOL_DECODERS } from "./symbol-decoders";

const SIDC = "10031000001211000000";

describe("the symbol decoders", () => {
    it("decode a symbol message into a symbol carrying its code", () => {
        const element = SYMBOL_DECODERS.fromMessage(
            {
                positions: [-77, 38],
                values: { symbol: { string: SIDC } },
            },
            {},
        );

        expect(element && Symbol.is(element)).toBe(true);
        expect(element?.getCode()).toBe(SIDC);
    });

    it("read a symbol back from the row it writes, with its code", () => {
        const symbol = Symbol.create({ position: [-77, 38], sidc: SIDC });

        const read = SYMBOL_DECODERS.fromFeature(symbol.toFeature(), {});

        expect(read && Symbol.is(read)).toBe(true);
        expect(read?.getCode()).toBe(SIDC);
        expect(read?.geometry.getAllPos()).toEqual([-77, 38]);
    });
});
