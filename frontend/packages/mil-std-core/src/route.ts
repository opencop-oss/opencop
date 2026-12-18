// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { LRU } from "@opencop/utils";
import { milsymbolAccepts } from "./milsymbol";
import type { ResolvedCode, Standard } from "./mil-sym-ts";
import { readVersion } from "./sidc-version";

/** The library that draws a code's icon. */
export type IconLibrary = "milsymbol" | "mil-sym-ts";

/** Which library draws a stored code's icon, and the code's facts from the standard's tables. */
export interface IconRoute {
    readonly library: IconLibrary;
    /**
     * The row facts mil-sym-ts's tables hold for the code (its 2525D row for a converted 2525C
     * code; the same code as `11` for a version `12` code), or `null` when no table knows it —
     * a code only milsymbol draws, such as a 2525B-only code TAK sends.
     */
    readonly facts: ResolvedCode | null;
}

/** Chooses, per stored code, the library that draws its icon. Its members are plain functions. */
export interface IconRouter {
    /** The plugin's standard: code resolution and mil-sym-ts icons. */
    readonly standard: Standard;
    /**
     * The route for `code`, or `null` when it gets no icon: no library knows it, or the
     * standard calls it a catalog header. Cached per code.
     */
    readonly route: (code: string) => IconRoute | null;
}

const ROUTE_CACHE_SIZE = 5_000;
/**
 * APP-6D change 2 has no table in mil-sym-ts; its codes take the facts of the same code as `11`.
 * Which table an edition reads is also decided by the standard's `10` → `11` fallback
 * (`mil-sym-ts/standard.ts`) and by each plugin's catalog; check them before changing this.
 */
const APP6D_CH2 = "12";
const D_CH1 = "11";

/**
 * A router on a plugin's {@link Standard}. Gates, then delegates — no draw is attempted and
 * retried on another library. Whether milsymbol has a code is its own `isValid()` table check,
 * deterministic and cached (a throw counts as no); a generated per-version catalog can answer it
 * instead without changing this interface. In order:
 *
 * 1. Neither a letter nor a numeric code, or version digits no edition uses: no route.
 * 2. Facts first, from the standard (which converts a 2525C code and reads a `10` code missing
 *    from APP-6D as `11`; a `12` code is read as `11` here). A catalog header: no route.
 * 3. A `12` code: milsymbol when it accepts the code and the facts are not multipoint, else no
 *    route — mil-sym-ts cannot draw a `12` code as stored.
 * 4. A multipoint graphic: mil-sym-ts, whose small glyph is the graphic's preview. milsymbol
 *    draws no multipoint graphic, though it accepts a few such codes.
 * 5. milsymbol accepts the stored code: milsymbol, so one library draws every symbol it can.
 * 6. Facts exist: mil-sym-ts (the weather points and control-measure points milsymbol lacks).
 * 7. Otherwise: no route.
 *
 * The stored code is never rewritten: milsymbol draws it as stored; mil-sym-ts draws the
 * standard's resolved code (a 2525C code's conversion, a `10` code's `11` reading).
 */
export function createRouter(standard: Standard): IconRouter {
    const cache = new LRU<string, IconRoute | null>(ROUTE_CACHE_SIZE);

    function decide(code: string): IconRoute | null {
        const version = readVersion(code);
        if (!version || (version.family === "numeric" && !version.edition)) return null;
        const app6dCh2 = version.family === "numeric" && version.digits === APP6D_CH2;
        const facts = standard.resolveStandard(app6dCh2 ? D_CH1 + code.slice(2) : code);
        if (facts?.header) return null;
        if (app6dCh2)
            return !facts?.multiPoint && milsymbolAccepts(code)
                ? { library: "milsymbol", facts }
                : null;
        if (facts?.multiPoint) return { library: "mil-sym-ts", facts };
        if (milsymbolAccepts(code)) return { library: "milsymbol", facts };
        if (facts) return { library: "mil-sym-ts", facts };
        return null;
    }

    return {
        standard,
        route: (code) => {
            const cached = cache.get(code);
            if (cached !== undefined) return cached;
            const result = decide(code);
            cache.set(code, result);
            return result;
        },
    };
}
