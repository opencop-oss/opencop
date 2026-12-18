// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { beforeEach, describe, expect, it, vi } from "vitest";
import { CUSTOM_ATTRIBUTES_STORAGE_KEY, useCustomAttributesStore } from "./custom-attributes.store";

const PERSIST_KEY = CUSTOM_ATTRIBUTES_STORAGE_KEY;
const WATCHBOX_ERA_KEY = "opencop:watchbox-filter";

/** One attribute in the saved shape. */
const savedAttribute = (name: string) => ({
    field: name,
    label: name,
    path: `properties.opencop.attributes.${name}`,
    custom: true,
});

/** A saved envelope at version 1 holding `names`. */
const savedEnvelope = (...names: string[]) =>
    JSON.stringify({
        state: { customFields: Object.fromEntries(names.map((n) => [n, savedAttribute(n)])) },
        version: 1,
    });

/**
 * A fresh copy of the store module, so its load-time adoption runs against what is saved now.
 * It does not rehydrate: the store reads storage once, when it is created, so these tests also
 * fail if adoption ever runs after the store is created.
 */
async function loadStore() {
    vi.resetModules();
    const { useCustomAttributesStore: store } = await import("./custom-attributes.store");
    return store;
}

describe("custom attributes store", () => {
    beforeEach(() => {
        localStorage.clear();
    });

    // The shape predates this store; a new version or shape would lose every saved attribute.
    it("saves attributes under the host key, in their original shape, at version 1", () => {
        useCustomAttributesStore.getState().actions.addAttribute("callsign");

        expect(JSON.parse(localStorage.getItem(PERSIST_KEY) ?? "null")).toEqual({
            state: {
                customFields: {
                    callsign: {
                        field: "callsign",
                        label: "callsign",
                        path: "properties.opencop.attributes.callsign",
                        custom: true,
                    },
                },
            },
            version: 1,
        });

        useCustomAttributesStore.getState().actions.removeAttribute("callsign");
    });

    it("reads back attributes saved in that shape", async () => {
        localStorage.setItem(
            PERSIST_KEY,
            JSON.stringify({
                state: {
                    customFields: {
                        hull: {
                            field: "hull",
                            label: "hull",
                            path: "properties.opencop.attributes.hull",
                            custom: true,
                        },
                    },
                },
                version: 1,
            }),
        );

        await useCustomAttributesStore.persist.rehydrate();

        expect(useCustomAttributesStore.getState().names).toEqual(["hull"]);
        useCustomAttributesStore.getState().actions.removeAttribute("hull");
    });

    it("drops a stored name the backend would refuse", async () => {
        const saved = (name: string) => ({
            field: name,
            label: name,
            path: `properties.opencop.attributes.${name}`,
            custom: true,
        });
        localStorage.setItem(
            PERSIST_KEY,
            JSON.stringify({
                state: { customFields: { hull: saved("hull"), "a.b": saved("a.b") } },
                version: 1,
            }),
        );

        await useCustomAttributesStore.persist.rehydrate();

        expect(useCustomAttributesStore.getState().names).toEqual(["hull"]);
        useCustomAttributesStore.getState().actions.removeAttribute("hull");
    });

    describe("persistence migration", () => {
        it("carries a custom field forward from a pre-rename v0 blob", async () => {
            // v0 persisted the whole `fields` map, built-ins included, under `fields`
            // rather than `customFields` — the shape `merge` reads today.
            localStorage.setItem(
                PERSIST_KEY,
                JSON.stringify({
                    state: {
                        fields: {
                            kind: { field: "kind", label: "Kind", path: "properties.opencop.kind" },
                            displayName: {
                                field: "displayName",
                                label: "Display Name",
                                path: "properties.opencop.displayName",
                            },
                            sidc: {
                                field: "sidc",
                                label: "SIDC",
                                path: "properties.opencop.element.symbol",
                            },
                            standardIdentity: {
                                field: "standardIdentity",
                                label: "Standard Identity",
                                path: "properties.opencop.element.symbol",
                            },
                            symbolSet: {
                                field: "symbolSet",
                                label: "Symbol Set",
                                path: "properties.opencop.element.symbol",
                            },
                            callsign: {
                                field: "callsign",
                                label: "callsign",
                                path: "properties.opencop.attributes.callsign",
                                custom: true,
                            },
                        },
                    },
                    version: 0,
                }),
            );

            await useCustomAttributesStore.persist.rehydrate();

            expect(useCustomAttributesStore.getState().names).toEqual(["callsign"]);
        });
    });

    describe("adopting attributes saved under the watchbox-era key", () => {
        it("loads them under the host key and leaves the old key in place", async () => {
            localStorage.setItem(WATCHBOX_ERA_KEY, savedEnvelope("hull", "callsign"));

            const store = await loadStore();

            expect(store.getState().names).toEqual(["hull", "callsign"]);
            expect(localStorage.getItem(PERSIST_KEY)).toBe(savedEnvelope("hull", "callsign"));
            expect(localStorage.getItem(WATCHBOX_ERA_KEY)).toBe(savedEnvelope("hull", "callsign"));
        });

        it("never overwrites a value already saved under the host key", async () => {
            localStorage.setItem(PERSIST_KEY, savedEnvelope("hull"));
            localStorage.setItem(WATCHBOX_ERA_KEY, savedEnvelope("callsign"));

            const store = await loadStore();

            expect(store.getState().names).toEqual(["hull"]);
            expect(localStorage.getItem(PERSIST_KEY)).toBe(savedEnvelope("hull"));
        });

        it("keeps an emptied host key empty rather than adopting again", async () => {
            localStorage.setItem(PERSIST_KEY, savedEnvelope());
            localStorage.setItem(WATCHBOX_ERA_KEY, savedEnvelope("callsign"));

            const store = await loadStore();

            expect(store.getState().names).toEqual([]);
        });

        it("still migrates an adopted v0 blob", async () => {
            localStorage.setItem(
                WATCHBOX_ERA_KEY,
                JSON.stringify({
                    state: {
                        fields: {
                            kind: { field: "kind", label: "Kind", path: "properties.opencop.kind" },
                            callsign: savedAttribute("callsign"),
                        },
                    },
                    version: 0,
                }),
            );

            const store = await loadStore();

            expect(store.getState().names).toEqual(["callsign"]);
        });

        it("starts empty when neither key holds a value", async () => {
            const store = await loadStore();

            expect(store.getState().names).toEqual([]);
            expect(localStorage.getItem(PERSIST_KEY)).toBeNull();
        });
    });
});
