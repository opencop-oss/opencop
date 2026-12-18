// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { Catalog } from "../core";

/** Which Symbol Editor fields apply to a code, from the modifiers its library row accepts. */
export interface SymbolFields {
    /** Echelon, mobility or towed-array amplifier (SIDC positions 9–10). */
    amplifier: boolean;
    feintDummy: boolean;
    headquarters: boolean;
    taskForce: boolean;
    /** Operational condition, which shares the status digit with Present/Anticipated. */
    condition: boolean;
}

/** Echelon (units), mobility (equipment), towed array (subsurface, via the auxiliary-equipment amplifier). */
const AMPLIFIER_KEYS = [
    "B_ECHELON",
    "R_MOBILITY_INDICATOR",
    "R2_SIGNIT_MOBILITY_INDICATOR",
    "AG_AUX_EQUIP_INDICATOR",
];

/**
 * Decided from library data, not symbol-set numbers: a unit accepts an echelon and an
 * HQ staff, equipment a mobility indicator, a control-measure or weather point neither.
 */
export function symbolFields(sidc: string): SymbolFields {
    const keys = new Set(Catalog.getModifierKeys(sidc));
    return {
        amplifier: AMPLIFIER_KEYS.some((key) => keys.has(key)),
        feintDummy: keys.has("AB_FEINT_DUMMY_INDICATOR"),
        headquarters: keys.has("S_HQ_STAFF_INDICATOR"),
        taskForce: keys.has("D_TASK_FORCE_INDICATOR"),
        condition: keys.has("AL_OPERATIONAL_CONDITION"),
    };
}
