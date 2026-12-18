// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from "vitest";
import { adoptLegacyEditorPreferences, adoptLegacyHistory } from "./storage-adoption";
import type { HistoryEntry } from "@opencop/mil-std-core";
import { SYMBOL_HISTORY_STORAGE_KEY } from "./ui/history.util";
import {
    createSymbolEditorPreferencesStore,
    EDITOR_PREFERENCES_STORAGE_KEY,
} from "./ui/editor-preferences.store";
import { createSymbolHistoryStore } from "./ui/symbol-history.store";
import { createMilSymbolsStores, type MilSymbolsStores } from "./ui/MilSymbolsContext";
import { createTestHost } from "@opencop/plugin-sdk/testing";
import plugin from "./plugin";

vi.mock("./ui/MilSymbolsContext", async (importOriginal) => {
    const actual = await importOriginal<typeof import("./ui/MilSymbolsContext")>();
    return { ...actual, createMilSymbolsStores: vi.fn(actual.createMilSymbolsStores) };
});

const SYMBOLOGY_HISTORY = "opencop.plugin.opencop.symbology.symbol-history";
const SYMBOLOGY_AUTO_HIDE = "opencop.plugin.opencop.symbology.tool-editor-auto-hide";
const PRE_PLUGIN_HISTORY = "opencop:symbol-history";
const PRE_PLUGIN_FAVORITES = "opencop:symbol-favorites";
const PRE_PLUGIN_RECENTS = "opencop:symbol-recents";
const PRE_PLUGIN_AUTO_HIDE = "tool-editor-auto-hide";

const entry = (sidc: string): HistoryEntry => ({ id: sidc, sidc, modifiers: {} });

/** The `persist` envelope a zustand store saves: `{ state, version }`. */
const envelope = (recents: HistoryEntry[], favorites: HistoryEntry[] = []) => ({
    state: { favorites, recents },
    version: 0,
});

const sidcs = (entries: readonly HistoryEntry[]) => entries.map((e) => e.sidc);

const seed = (key: string, value: unknown) => localStorage.setItem(key, JSON.stringify(value));
const saved = (key: string): unknown => JSON.parse(localStorage.getItem(key) ?? "null");

const adoptHistory = () => adoptLegacyHistory(SYMBOL_HISTORY_STORAGE_KEY);
const adoptPreferences = () => adoptLegacyEditorPreferences(EDITOR_PREFERENCES_STORAGE_KEY);

beforeEach(() => {
    localStorage.clear();
});

describe("operator data from the symbology plugin, through the real plugin", () => {
    it("loads when the plugin installs, and stays after it is uninstalled", () => {
        seed(SYMBOLOGY_HISTORY, envelope([], [{ ...entry("FAV"), label: "Alpha" }]));
        seed(SYMBOLOGY_AUTO_HIDE, true);

        const host = createTestHost({ plugin });
        const stores = vi.mocked(createMilSymbolsStores).mock.results.at(-1)!
            .value as MilSymbolsStores;

        expect(host.problems).toEqual([]);
        expect(stores.history.getState().favorites.map((f) => f.label)).toEqual(["Alpha"]);
        expect(stores.preferences.getState().autoHide).toBe(true);

        stores.history.getState().addRecent({ sidc: "NEW", modifiers: {} });
        host.uninstall();

        expect(
            sidcs((saved(SYMBOL_HISTORY_STORAGE_KEY) as ReturnType<typeof envelope>).state.recents),
        ).toEqual(["NEW"]);
        expect(localStorage.getItem(SYMBOLOGY_HISTORY)).not.toBeNull();
    });
});

describe("each factory adopts before it makes its store", () => {
    it("loads the adopted history", () => {
        seed(SYMBOLOGY_HISTORY, envelope([], [entry("A")]));

        expect(sidcs(createSymbolHistoryStore().getState().favorites)).toEqual(["A"]);
    });

    it("loads the adopted auto-hide preference", () => {
        seed(SYMBOLOGY_AUTO_HIDE, true);

        expect(createSymbolEditorPreferencesStore().getState().autoHide).toBe(true);
    });
});

describe("adopting the symbol history the symbology plugin kept", () => {
    it("adopts it when this plugin holds none, and leaves the symbology plugin's copy", () => {
        seed(SYMBOLOGY_HISTORY, envelope([entry("S")]));

        adoptHistory();

        expect(saved(SYMBOL_HISTORY_STORAGE_KEY)).toEqual(envelope([entry("S")]));
        expect(localStorage.getItem(SYMBOLOGY_HISTORY)).not.toBeNull();
    });

    it("never overwrites history this plugin already saved", () => {
        seed(SYMBOLOGY_HISTORY, envelope([entry("OLD")]));
        seed(SYMBOL_HISTORY_STORAGE_KEY, envelope([entry("NEW")]));

        adoptHistory();

        expect(saved(SYMBOL_HISTORY_STORAGE_KEY)).toEqual(envelope([entry("NEW")]));
    });

    it("prefers the symbology plugin's copy over the pre-plugin keys, and keeps them", () => {
        seed(SYMBOLOGY_HISTORY, envelope([entry("PLUGIN")]));
        seed(PRE_PLUGIN_HISTORY, envelope([entry("RAW")]));

        adoptHistory();

        expect(saved(SYMBOL_HISTORY_STORAGE_KEY)).toEqual(envelope([entry("PLUGIN")]));
        expect(localStorage.getItem(PRE_PLUGIN_HISTORY)).not.toBeNull();
    });

    it("skips a symbology slot that is not a history", () => {
        seed(SYMBOLOGY_HISTORY, { state: { recents: "oops" } });
        seed(PRE_PLUGIN_HISTORY, envelope([entry("RAW")]));

        adoptHistory();

        expect(saved(SYMBOL_HISTORY_STORAGE_KEY)).toEqual(envelope([entry("RAW")]));
    });

    it("skips an empty symbology history, so the pre-plugin one is still adopted", () => {
        seed(SYMBOLOGY_HISTORY, envelope([]));
        seed(PRE_PLUGIN_HISTORY, envelope([entry("RAW")]));

        adoptHistory();

        expect(saved(SYMBOL_HISTORY_STORAGE_KEY)).toEqual(envelope([entry("RAW")]));
    });
});

describe("adopting the pre-plugin symbol history", () => {
    it("adopts the raw envelope, with a missing list read as empty, and clears every raw key", () => {
        seed(PRE_PLUGIN_HISTORY, { state: { favorites: [entry("A")] } });
        seed(PRE_PLUGIN_RECENTS, [entry("STALE")]);

        adoptHistory();

        expect(saved(SYMBOL_HISTORY_STORAGE_KEY)).toEqual(envelope([], [entry("A")]));
        expect(localStorage.getItem(PRE_PLUGIN_HISTORY)).toBeNull();
        expect(localStorage.getItem(PRE_PLUGIN_RECENTS)).toBeNull();
    });

    it("falls back to the oldest favorites/recents pair", () => {
        seed(PRE_PLUGIN_FAVORITES, [entry("PAIR")]);

        adoptHistory();

        expect(saved(SYMBOL_HISTORY_STORAGE_KEY)).toEqual(envelope([], [entry("PAIR")]));
        expect(localStorage.getItem(PRE_PLUGIN_FAVORITES)).toBeNull();
    });

    it("adopts nothing from empty lists and clears nothing", () => {
        seed(PRE_PLUGIN_HISTORY, envelope([]));

        adoptHistory();

        expect(localStorage.getItem(SYMBOL_HISTORY_STORAGE_KEY)).toBeNull();
        expect(localStorage.getItem(PRE_PLUGIN_HISTORY)).not.toBeNull();
    });

    it("neither adopts nor clears a value that is not a history", () => {
        seed(PRE_PLUGIN_HISTORY, { state: { recents: "oops" } });

        adoptHistory();

        expect(localStorage.getItem(SYMBOL_HISTORY_STORAGE_KEY)).toBeNull();
        expect(localStorage.getItem(PRE_PLUGIN_HISTORY)).not.toBeNull();
    });

    it("adopts nothing from a value that is not JSON", () => {
        localStorage.setItem(PRE_PLUGIN_HISTORY, "{not json");

        adoptHistory();

        expect(localStorage.getItem(SYMBOL_HISTORY_STORAGE_KEY)).toBeNull();
    });
});

describe("adopting the editor's auto-hide preference", () => {
    const preference = (autoHide: boolean) => ({ state: { autoHide }, version: 0 });

    it("adopts the symbology plugin's preference and leaves it in place", () => {
        seed(SYMBOLOGY_AUTO_HIDE, true);

        adoptPreferences();

        expect(saved(EDITOR_PREFERENCES_STORAGE_KEY)).toEqual(preference(true));
        expect(localStorage.getItem(SYMBOLOGY_AUTO_HIDE)).toBe("true");
    });

    it("falls back to the pre-plugin preference, which another plugin also reads, so keeps it", () => {
        seed(PRE_PLUGIN_AUTO_HIDE, true);

        adoptPreferences();

        expect(saved(EDITOR_PREFERENCES_STORAGE_KEY)).toEqual(preference(true));
        expect(localStorage.getItem(PRE_PLUGIN_AUTO_HIDE)).toBe("true");
    });

    it("leaves this plugin's own preference alone", () => {
        seed(SYMBOLOGY_AUTO_HIDE, true);
        seed(EDITOR_PREFERENCES_STORAGE_KEY, preference(false));

        adoptPreferences();

        expect(saved(EDITOR_PREFERENCES_STORAGE_KEY)).toEqual(preference(false));
    });

    it("ignores a value that is not a boolean", () => {
        seed(SYMBOLOGY_AUTO_HIDE, "yes");

        adoptPreferences();

        expect(localStorage.getItem(EDITOR_PREFERENCES_STORAGE_KEY)).toBeNull();
    });
});

describe("a localStorage that throws", () => {
    it("skips adoption", () => {
        const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
            throw new Error("storage blocked");
        });

        expect(() => adoptHistory()).not.toThrow();
        expect(() => adoptPreferences()).not.toThrow();
        getItem.mockRestore();
    });
});
