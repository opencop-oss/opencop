// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { MSLookup, SectorModUtils } from "@armyc2.c5isr.renderer/mil-sym-ts-web";
import { labelToLocaleKey } from "@opencop/utils";
import { resolveStandard, symbolCapable } from "./capability";
import type { SIDCEntity, SIDCEntityType, SIDCLabel, SIDCSymbolSet } from "../sidc";

/**
 * The Symbol tool's browser catalog for one standard, built from the library's own tables.
 *
 * Every row of the standard's table is placed in the symbol set → entity → type → subtype
 * tree by its entity-code digits. A row the Symbol tool can draw ({@link symbolCapable}:
 * known, not a catalog header, single-point) is selectable. A header or a row whose descendants are
 * selectable stays as a non-selectable folder; anything else is dropped, so every folder
 * leads to at least one selectable symbol. Labels are the library's names; locale keys are
 * derived from them with {@link labelToLocaleKey}, the same rule the translations use.
 *
 * Built on first use per standard and kept for the page's lifetime: the library's tables
 * are fixed for a pinned version.
 */

/** The standards whose tables the library ships, by SIDC version digits. */
export type CatalogStandard = "10" | "11" | "15" | "16";

/** Version digits → the standard whose table the library reads for them (`13` → `15`, `14` → `16`). */
export function catalogStandardOf(version: string): CatalogStandard {
    switch (version) {
        case "10":
        case "11":
        case "15":
        case "16":
            return version;
        case "13":
            return "15";
        case "14":
            return "16";
        default:
            return "11";
    }
}

function label(text: string, selectable = true): SIDCLabel {
    return {
        label: text,
        localeKey: labelToLocaleKey(text),
        ...(selectable ? {} : { selectable: false }),
    };
}

function sectorModifiers(
    standard: number,
    set: string,
    location: 1 | 2,
): Record<string, SIDCLabel> {
    let list: string[][] = [];
    try {
        list = SectorModUtils.getInstance().getSectorModList(standard, Number(set), location) ?? [];
    } catch {
        list = [];
    }
    return Object.fromEntries(list.map(([code, name]) => [code, label(name)]));
}

interface Row {
    id: string;
    name: string;
    path: string[];
    selectable: boolean;
}

function readRows(standard: CatalogStandard): Row[] {
    const lookup = MSLookup.getInstance();
    // The standard's own ids, then — for APP-6D — the 2525D change 1 ids that
    // `resolveStandard` makes drawable as `10` codes, so every code the Symbol tool
    // accepts has a node in its standard's tree.
    const ids = lookup.getIDList(Number(standard));
    const own = new Set(ids);
    const fallback = standard === "10" ? lookup.getIDList(11).filter((id) => !own.has(id)) : [];
    const rows: Row[] = [];
    for (const id of [...ids, ...fallback].sort()) {
        const code = `${standard}03${id.slice(0, 2)}0000${id.slice(2, 8)}0000`;
        const resolved = resolveStandard(code);
        if (!resolved) continue;
        const info = lookup.getMSLInfo(resolved.code);
        if (!info || !info.getName()) continue;
        rows.push({
            id,
            name: info.getName(),
            path: (info.getPath() ?? "").split(" / ").filter((s) => s !== ""),
            selectable: symbolCapable(code),
        });
    }
    return rows;
}

function buildCatalog(standard: CatalogStandard): Record<string, SIDCSymbolSet> {
    const rows = readRows(standard);
    const byId = new Map(rows.map((r) => [r.id, r]));
    // An id is kept when it, or any descendant, is selectable.
    const keep = new Set<string>();
    for (const r of rows) {
        if (!r.selectable) continue;
        const [s, e, t] = [r.id.slice(0, 2), r.id.slice(2, 4), r.id.slice(4, 6)];
        keep.add(r.id);
        keep.add(`${s}${e}0000`);
        keep.add(`${s}${e}${t}00`);
    }

    const sets: Record<string, SIDCSymbolSet> = {};
    const folderLabel = (id: string, fallbackPath: string[], depth: number): SIDCLabel => {
        const row = byId.get(id);
        if (row) return label(row.name, row.selectable);
        return label(fallbackPath[depth] ?? id, false);
    };

    for (const r of rows) {
        if (!keep.has(r.id)) continue;
        const [s, e, t, st] = [
            r.id.slice(0, 2),
            r.id.slice(2, 4),
            r.id.slice(4, 6),
            r.id.slice(6, 8),
        ];
        const set = (sets[s] ??= {
            ...label(r.path[0] ?? s),
            entities: {},
            sectorOneModifiers: sectorModifiers(Number(standard), s, 1),
            sectorTwoModifiers: sectorModifiers(Number(standard), s, 2),
        });
        const entity: SIDCEntity = (set.entities[e] ??= {
            ...folderLabel(`${s}${e}0000`, r.path, 1),
            entityTypes: {},
        });
        if (t === "00" && st === "00") continue;
        const type: SIDCEntityType = (entity.entityTypes[t] ??= {
            ...folderLabel(`${s}${e}${t}00`, r.path, 2),
            entitySubTypes: {},
        });
        if (st === "00") continue;
        type.entitySubTypes[st] = label(r.name, r.selectable);
    }
    return sets;
}

const catalogs = new Map<CatalogStandard, Record<string, SIDCSymbolSet>>();

/** The Symbol tool's catalog for a standard: symbol sets keyed by their two-digit code. */
export function symbolCatalog(standard: CatalogStandard): Record<string, SIDCSymbolSet> {
    let catalog = catalogs.get(standard);
    if (!catalog) {
        catalog = buildCatalog(standard);
        // eslint-disable-next-line opencop/no-module-state -- a memo of the library's tables for one standard: the same for every install, and it holds no plugin or operator state
        catalogs.set(standard, catalog);
    }
    return catalog;
}
