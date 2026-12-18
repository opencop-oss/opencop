// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { act, fireEvent, render, screen, testRuntime } from "~/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { noop } from "lodash";
import { Line, Polygon } from "@opencop/elements";
import { ELEMENT_STORE_ID, polygonGrammar } from "@opencop/tools";
import { useHistoricalStore } from "~/features/historical/data-plane/historical.store";
import { type Session } from "~/features/map/interaction-runtime/session/interaction.store";
import { resetInteractionForTest, setSessionForTest } from "~/test/interaction";

import { LASSO_TOOL_ID, lassoDescriptor } from "~/plugins/lasso/lasso.descriptor";
import { installPlugins } from "~/test/plugins";
import { MEASURE_TOOL_ID } from "~/plugins/measure/measure-session";

/** The ids the host stores the lasso and measure tools under. */
const LASSO = `opencop.lasso:${LASSO_TOOL_ID}`;
const MEASURE = `opencop.measure:${MEASURE_TOOL_ID}`;
import { watchboxDescriptor } from "~/plugins/watchbox/watchbox.descriptor";
import { type ToolDescriptor } from "~/features/contributions/tool-registry";

import { nativeOwner } from "@opencop/contributions/containment";
import { HOST_OWNER } from "@opencop/contributions/host";
import { DrawActions } from "./DrawActions";
import { registerTool, registerToolbarItem } from "~/test/registries";

const { mockActivate, mockExit } = vi.hoisted(() => ({
    mockActivate: vi.fn(),
    mockExit: vi.fn(),
}));

vi.mock("~/features/map/interaction-runtime/session/commands", () => ({
    activate: (...args: unknown[]) => mockActivate(...args),
    exit: (...args: unknown[]) => mockExit(...args),
}));

/** A custody-less tool waiting for its first click. */
function waitingSession(descriptorId: string): Session {
    return {
        kind: "draw",
        descriptorId,
        epoch: 1,
        params: {},
        custody: false,
        draft: null,
        locked: 0,
    };
}

/** A draw with a placed draft — in flight. */
function inFlightSession(descriptorId: string, custody: boolean): Session {
    return {
        kind: "draw",
        descriptorId,
        epoch: 1,
        params: {},
        custody,
        draft: { object: Polygon.create({ positions: [0, 0, 1, 1, 1, 0] }), placed: true },
        locked: 1,
    };
}

function editSession(descriptorId: string, custody: boolean): Session {
    return {
        kind: "edit",
        descriptorId,
        epoch: 1,
        product: Line.create({ positions: [0, 0, 1, 1] }),
        ref: { sourceId: "local", objectId: "x" },
        custody,
        params: {},
        isNew: true,
        sub: { hotspot: null, dragging: null },
    };
}

/** A shape tool as `install-shapes` registers it, with a button in the draw strip. */
const shapeDescriptor: ToolDescriptor = {
    id: "polygonTool",
    produces: { store: ELEMENT_STORE_ID, type: "polygon" },
    draw: { grammar: polygonGrammar },
};

function resetStores() {
    resetInteractionForTest();
    useHistoricalStore.setState({ mode: "live" });
}

let uninstall = noop;

beforeEach(() => {
    mockActivate.mockReset();
    mockExit.mockReset();
    act(() => {
        resetStores();
        // The interaction cluster as the app installs it (watchbox is flag-gated
        // and registered per test). A draw-strip button proves the cluster boundary.
        uninstall = installPlugins(["opencop.measure", "opencop.lasso"]);
        registerTool(shapeDescriptor);
        const shapeButton = registerToolbarItem(nativeOwner(HOST_OWNER), {
            id: "polygonTool",
            toolId: "polygonTool",
            label: "Polygon",
            icon: () => null,
        });
        const plugins = uninstall;
        uninstall = () => {
            shapeButton();
            plugins();
        };
    });
});

afterEach(() =>
    act(() => {
        uninstall();
        resetStores();
    }),
);

describe("DrawActions", () => {
    it("renders Interact, then the interaction cluster in order — and no draw-strip button", () => {
        render(<DrawActions />);

        const names = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
        expect(names).toEqual(["Interact", "Lasso", "Measure"]);
        expect(screen.queryByRole("button", { name: "Polygon" })).not.toBeInTheDocument();
    });

    it("activates the lasso descriptor by id", () => {
        render(<DrawActions />);

        act(() => {
            fireEvent.click(screen.getByRole("button", { name: "Lasso" }));
        });

        expect(mockActivate).toHaveBeenCalledWith(testRuntime(), LASSO);
    });

    it("activates measure with no params — the tool arms its default shape itself", () => {
        render(<DrawActions />);

        act(() => {
            fireEvent.click(screen.getByRole("button", { name: "Measure" }));
        });

        expect(mockActivate).toHaveBeenCalledWith(testRuntime(), MEASURE);
    });

    it("clicking the armed tool again leaves it (toggle), as in the picker", () => {
        act(() => setSessionForTest(waitingSession(LASSO)));

        render(<DrawActions />);

        const lasso = screen.getByRole("button", { name: "Lasso" });
        expect(lasso).toHaveAttribute("aria-pressed", "true");
        act(() => {
            fireEvent.click(lasso);
        });

        expect(mockExit).toHaveBeenCalledOnce();
        expect(mockActivate).not.toHaveBeenCalled();
    });

    it("keeps the tools enabled while a tool is only waiting for its first click (switching is allowed)", () => {
        act(() => setSessionForTest(waitingSession(LASSO)));

        render(<DrawActions />);

        expect(screen.getByRole("button", { name: "Lasso" })).toBeEnabled();
        expect(screen.getByRole("button", { name: "Measure" })).toBeEnabled();
    });

    it("disables the tools while any draft is in flight — a shape's included (Escape abandons, a tool switch does not)", () => {
        act(() => setSessionForTest(inFlightSession("polygonTool", true)));

        render(<DrawActions />);

        expect(screen.getByRole("button", { name: "Lasso" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Measure" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Interact" })).toBeEnabled();
    });

    it("disables every button while an element is being edited (Save/Cancel must resolve it)", () => {
        act(() => setSessionForTest(editSession("polygonTool", true)));

        render(<DrawActions />);

        expect(screen.getByRole("button", { name: "Interact" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Lasso" })).toBeDisabled();
        expect(screen.getByRole("button", { name: "Measure" })).toBeDisabled();
    });

    it("over a finished measurement the tools disable, Measure stays lit, and Interact still leaves", () => {
        // A finished measurement is an edit session without custody: switching
        // tools is not a way to abandon it, but there is nothing to save, so
        // leaving is always legal. The button stays pressed so the operator
        // can tell the measurement on display still belongs to the tool.
        act(() => setSessionForTest(editSession(MEASURE, false)));

        render(<DrawActions />);

        const measure = screen.getByRole("button", { name: "Measure" });
        expect(screen.getByRole("button", { name: "Lasso" })).toBeDisabled();
        expect(measure).toBeDisabled();
        expect(measure).toHaveAttribute("aria-pressed", "true");
        const interact = screen.getByRole("button", { name: "Interact" });
        expect(interact).toBeEnabled();
        act(() => {
            fireEvent.click(interact);
        });
        expect(mockExit).toHaveBeenCalledOnce();
    });

    it("exits the session when Interact is clicked while measuring", () => {
        act(() => setSessionForTest(waitingSession(MEASURE)));

        render(<DrawActions />);

        act(() => {
            fireEvent.click(screen.getByRole("button", { name: "Interact" }));
        });

        expect(mockExit).toHaveBeenCalledOnce();
    });

    it("drops an interaction-cluster button when its toolbar item is removed", () => {
        // Availability is registration (interaction-rules.md Q3): the button exists iff its
        // toolbar item does.
        const flagged: ToolDescriptor = { ...lassoDescriptor, id: "flaggedTool" };
        let dispose: () => void = () => {};
        act(() => {
            const tool = registerTool(flagged);
            const button = registerToolbarItem(nativeOwner(HOST_OWNER), {
                id: "flaggedTool",
                toolId: "flaggedTool",
                label: "Flagged",
                icon: () => null,
                placement: { at: { anchor: "interaction", side: "after" } },
            });
            dispose = () => {
                button();
                tool();
            };
        });

        render(<DrawActions />);
        expect(screen.getByRole("button", { name: "Flagged" })).toBeInTheDocument();

        act(() => dispose());

        expect(screen.queryByRole("button", { name: "Flagged" })).not.toBeInTheDocument();
    });

    it("renders Interact where the layout puts it: an item placed before it comes first", () => {
        const early: ToolDescriptor = { ...lassoDescriptor, id: "earlyTool" };
        let dispose: () => void = () => {};
        act(() => {
            const tool = registerTool(early);
            const button = registerToolbarItem(nativeOwner(HOST_OWNER), {
                id: "earlyTool",
                toolId: "earlyTool",
                label: "Early",
                icon: () => null,
                placement: { at: { anchor: "interact", side: "before" } },
            });
            dispose = () => {
                button();
                tool();
            };
        });

        render(<DrawActions />);

        const names = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
        expect(names).toEqual(["Early", "Interact", "Lasso", "Measure"]);
        act(() => dispose());
    });

    it("shows an item only while its tool is registered, whichever registered first", () => {
        const late: ToolDescriptor = { ...lassoDescriptor, id: "lateTool" };
        let disposeButton: () => void = () => {};
        act(() => {
            disposeButton = registerToolbarItem(nativeOwner(HOST_OWNER), {
                id: "lateTool",
                toolId: "lateTool",
                label: "Late",
                icon: () => null,
                placement: { at: { anchor: "interaction", side: "after" } },
            });
        });

        render(<DrawActions />);
        expect(screen.queryByRole("button", { name: "Late" })).not.toBeInTheDocument();

        let disposeTool: () => void = () => {};
        act(() => {
            disposeTool = registerTool(late);
        });
        expect(screen.getByRole("button", { name: "Late" })).toBeInTheDocument();

        act(() => disposeTool());
        expect(screen.queryByRole("button", { name: "Late" })).not.toBeInTheDocument();
        act(() => disposeButton());
    });

    it("in historical mode the tools disable and keep their names (a control must not rename itself)", () => {
        act(() => useHistoricalStore.setState({ mode: "historical" }));

        render(<DrawActions />);

        const lasso = screen.getByRole("button", { name: "Lasso" });
        expect(lasso).toBeDisabled();
        expect(lasso).toHaveAttribute("aria-pressed", "false");
        expect(screen.getByRole("button", { name: "Measure" })).toBeDisabled();
    });

    describe("watchbox", () => {
        it("never offers a toolbar button, even while its tool is registered: it registers no toolbar item and is started from its own panel", () => {
            act(() => {
                registerTool(watchboxDescriptor);
            });

            render(<DrawActions />);

            const names = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));
            expect(names).toEqual(["Interact", "Lasso", "Measure"]);
            expect(screen.queryByRole("button", { name: "Watchbox" })).not.toBeInTheDocument();
        });
    });
});
