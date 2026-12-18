#!/usr/bin/env node
// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Generates `cot-2525c.json`: 15-character 2525C codes in the lowercase form TAK
 * Cursor-on-Target tracks arrive in, for the library contract suite.
 *
 * {@link sidcForCotType} turns a track's CoT type into its 2525C code
 * (`a-f-G-U-C-I` → `sfgpuci--------`): lowercase, `-` padding, and `h` in position 11
 * for a ground installation.
 *
 * Inputs, all data rather than hand-picked codes:
 *  - every warfighting (`S`) row of mil-sym-ts's own 2525C→2525D table, turned into the
 *    CoT type a TAK client sends for it, for each affiliation {@link sidcForCotType} maps;
 *  - edge-case CoT types: every affiliation letter, short and over-long types, air and
 *    ground-installation types.
 *
 * Run from `opencop-web/`: `node plugins/mil-symbols/src/core/__contract__/corpus/generate-cot-corpus.mjs`
 */
import { writeFileSync } from "node:fs";
import { C2DLookup } from "@armyc2.c5isr.renderer/mil-sym-ts-web";

const AFFILIATIONS = { a: "f", f: "f", n: "n", s: "h", j: "h", k: "h", h: "h" };
const HIERARCHY_POSITIONS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

/** Converts a CoT type to its lowercase 2525C code. Returns "" for non-atom types. */
export function sidcForCotType(cotType) {
    if (!cotType) return "";
    const components = cotType.split("-");
    if (components.length < 2 || components[0] !== "a") return "";
    const sidc = "---------------".split("");
    sidc[0] = "s";
    sidc[1] = AFFILIATIONS[components[1]] ?? "u";
    if (components.length > 2 && components[2] !== "") {
        sidc[2] = components[2][0].toLowerCase();
        sidc[3] = "p";
    }
    const size = Math.min(components.length - 3, HIERARCHY_POSITIONS.length);
    for (let i = 0; i < size; i++) {
        const c = components[i + 3];
        if (c !== "") sidc[HIERARCHY_POSITIONS[i]] = c[0].toLowerCase();
    }
    if (sidc[2] === "g" && sidc[4] === "i" && sidc[10] === "-") sidc[10] = "h";
    return sidc.join("");
}

/**
 * Edge-case CoT types: every affiliation letter, short and over-long types, air and
 * ground-installation types.
 */
const EDGE_CASE_TYPES = [
    "a-p-G-U-C-I-d",
    "a-u-G-U-C-I-d",
    "a-a-G-U-C-I-d",
    "a-f-G-U-C-I-d",
    "a-n-G-U-C-I-d",
    "a-s-G-U-C-I-d",
    "a-j-G-U-C-I-d",
    "a-k-G-U-C-I-d",
    "a-h-G-U-C-I-d",
    "a-x-G-U-C-I-d",
    "a-f",
    "a-f-G",
    "a-f-G-U",
    "a-f-G-U-C",
    "a-f-G-U-C-I",
    "a-f-G-U-C-I-d-x-y-z-a-b-c-d",
    "a-f-A-M-F",
    "a-f-G-I",
    "a-f-G-I-A-B-C-D-E-F",
];

/** CoT type a TAK client sends for a 2525C table row such as `S*G*UCI---*****`. */
function cotTypeForRow(pattern, affiliation) {
    const dimension = pattern[2];
    const fn = pattern.slice(4, 10).replace(/-+$/, "");
    if (dimension === "*" || /[*-]/.test(fn)) return null;
    return ["a", affiliation, dimension, ...fn.split("")].join("-");
}

C2DLookup.getInstance();
// The library's private pattern table, read on purpose: it is the only list of 2525C
// patterns. Re-check this line on every library upgrade.
const table = C2DLookup._C2DLookup;
const cotTypes = new Set(EDGE_CASE_TYPES);
for (const pattern of table.keys()) {
    if (pattern[0] !== "S") continue;
    for (const affiliation of ["f", "h", "n", "u"]) {
        const cot = cotTypeForRow(pattern, affiliation);
        if (cot) cotTypes.add(cot);
    }
}

const entries = [...cotTypes]
    .sort()
    .map((cotType) => ({ cotType, sidc: sidcForCotType(cotType) }))
    .filter((e) => e.sidc.length === 15);

const out = new URL("./cot-2525c.json", import.meta.url);
writeFileSync(out, `${JSON.stringify(entries, null, 4)}\n`);
console.log(`wrote ${entries.length} entries to ${out.pathname}`);
