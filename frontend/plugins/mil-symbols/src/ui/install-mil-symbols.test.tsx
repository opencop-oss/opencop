// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import type {
    ElementMapper,
    ElementTypeRegistration,
    ToolbarItemContribution,
} from "@opencop/contributions";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { SIDC, defaultSymbolSidc } from "../core";
import type { Element } from "@opencop/elements";
import {
    resolveGrammar,
    type DrawHintState,
    type ToolDescriptor,
    producedElementType,
} from "@opencop/tools";
import { installMilSymbols } from "./install-mil-symbols";
import { createMilSymbolsStores, type MilSymbolsStores } from "./MilSymbolsContext";

vi.mock("./MilSymbolsContext", async (importOriginal) => {
    const actual = await importOriginal<typeof import("./MilSymbolsContext")>();
    return { ...actual, createMilSymbolsStores: vi.fn(actual.createMilSymbolsStores) };
});

/** The stores the `n`th install made (the first by default). */
const installed = (n = 0): MilSymbolsStores =>
    vi.mocked(createMilSymbolsStores).mock.results[n]!.value as MilSymbolsStores;

/**
 * The plugin contributes its own tool through the shared `ContributionContext` —
 * the same path a plugin's `install(ctx)` uses. These assert the contribution
 * survives intact (grammar, editors, element-type mapping) and that the `symbol` type's
 * `onCommit` hook replaces the old hardcoded `if (type === "symbol")` branch in the generic
 * save path.
 */
/**
 * Captures what `install` contributes, standing in for whichever context calls it —
 * the plugin manager's recorder in production. Registering against a local fake is
 * the point: the plugin cannot reach the host's registries, and asserting the
 * *contribution* rather than the registry's state is what makes these tests survive
 * the move.
 */
const tools = new Map<string, ToolDescriptor>();
const mappers: ElementMapper[] = [];
const elementTypes = new Map<string, ElementTypeRegistration>();
const toolbarItems: ToolbarItemContribution[] = [];

const getTool = (id: string) => tools.get(id);
const toolForElementType = (type: string) =>
    [...tools.values()].find((tool) => producedElementType(tool.produces) === type);
const ARMED: DrawHintState = { phase: "armed", placed: 0, movable: true };
/** The first line a grammar shows before its first click — which names its interaction. */
const armedHint = (tool: ToolDescriptor, params = {}) =>
    resolveGrammar(tool, params)?.hints(ARMED)[0]?.key;

beforeAll(() => {
    localStorage.clear();
    installMilSymbols({
        registerElementType: (registration) =>
            elementTypes.set(registration.type, registration as ElementTypeRegistration),
        registerTool: (tool) => tools.set(tool.id, tool),
        registerToolbarItem: (item) => toolbarItems.push(item),
        registerElementMapper: (mapper) => mappers.push(mapper as unknown as ElementMapper),
    });
});

describe("installMilSymbols — the scene mappers", () => {
    it("draws symbols, with a thumbnail and a text toggle", () => {
        expect(
            mappers.map(({ type, textSetting, preview }) => [type, !!textSetting, !!preview]),
        ).toEqual([["symbol", true, true]]);
    });
});

describe("installMilSymbols — contributes its tools to the shared registry", () => {
    it("registers the symbol tool alone", () => {
        expect([...tools.keys()]).toEqual(["symbolTool"]);
    });

    it("symbolTool builds its element from the params SIDC, not a shared default", () => {
        const sidc = SIDC.fromString("10061000141211000000");
        const grammar = resolveGrammar(getTool("symbolTool")!, { sidc });

        expect(armedHint(getTool("symbolTool")!, { sidc })).toBe("drawHints.point.place");
        // The created element carries the code up front — `@opencop/elements` has
        // no default symbol code, so nothing seeds it after the fact.
        expect((grammar?.create([0, 0]) as Element).getCode()).toBe("10061000141211000000");
    });

    it("symbolTool falls back to the plugin's own default when params are empty", () => {
        const draft = resolveGrammar(getTool("symbolTool")!, {})?.create([0, 0]) as Element;
        expect(draft.getCode()).toBe(defaultSymbolSidc().toString());
    });

    it("mounts its editor, and its element type has no formatting bar", () => {
        expect(getTool("symbolTool")?.editor).toBeDefined();
        expect(elementTypes.get("symbol")?.style).toBeUndefined();
    });

    it("gives the tool a toolbar button labelled from the plugin's own namespace", () => {
        expect(toolbarItems.map(({ id, toolId, labelKey }) => [id, toolId, labelKey])).toEqual([
            ["symbolTool", "symbolTool", "mil-symbols:toolbar.symbol"],
        ]);
    });

    it("maps the symbol element type to its tool, and draws no graphic", () => {
        expect(toolForElementType("symbol")?.id).toBe("symbolTool");
        expect(toolForElementType("graphic")).toBeUndefined();
    });
});

describe("installMilSymbols — the state it makes", () => {
    it("makes its stores once per install, and a second install makes its own", () => {
        const results = vi.mocked(createMilSymbolsStores).mock.results;
        const start = results.length;

        installMilSymbols({
            registerElementType: () => undefined,
            registerTool: () => {},
            registerToolbarItem: () => {},
            registerElementMapper: () => {},
        });
        installMilSymbols({
            registerElementType: () => undefined,
            registerTool: () => {},
            registerToolbarItem: () => {},
            registerElementMapper: () => {},
        });

        const [first, second] = results.slice(start).map((r) => r.value as MilSymbolsStores);
        expect(results).toHaveLength(start + 2);
        expect(second!.history).not.toBe(first!.history);
        expect(second!.preferences).not.toBe(first!.preferences);
    });
});

describe("the symbol type's onCommit — replaces the hardcoded symbol branch in save()", () => {
    it("records the saved symbol's SIDC in the plugin's recents", () => {
        const sidc = defaultSymbolSidc().toString();
        const element = {
            getCode: () => sidc,
            getModifiers: () => ({}),
        } as never;

        elementTypes.get("symbol")?.onCommit?.(element);

        expect(installed().history.getState().recents[0]?.sidc).toBe(sidc);
    });

    it("does nothing for an element with no code", () => {
        const before = installed().history.getState().recents.length;
        const element = { getCode: () => undefined, getModifiers: () => ({}) } as never;

        elementTypes.get("symbol")?.onCommit?.(element);

        expect(installed().history.getState().recents).toHaveLength(before);
    });
});
