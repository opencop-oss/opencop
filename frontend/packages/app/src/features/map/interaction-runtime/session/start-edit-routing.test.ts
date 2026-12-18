// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * Which tool an edit session is given: the tool that produces the element's
 * type, else the generic edit. The fixture stands in for symbology — its tool and
 * its `symbol` mapper — and the real media-icons subject draws `media-icon`
 * elements and has no tool, so a media icon gets the generic edit by type alone.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Line, MediaIcon, Point, Symbol } from "@opencop/elements";
import type { ToolDescriptor } from "@opencop/tools";
import { createPointGrammar } from "@opencop/tools";
import { ELEMENT_STORE_ID } from "@opencop/tools";
import { pluginOwner } from "~/features/contributions/contribution-guard";
import { installMediaIcons } from "~/plugins/media-icons/install-media-icons";
import { getInteractionState } from "./interaction.store";
import { cancel, startEdit } from "./commands";
import { attachHost } from "../host";
import {
    fakeDeps,
    installInteractionRuntimeHarness,
    ownElementTypes,
} from "~/test/interaction-runtime-harness";
import { registerElementMapper, registerTool } from "~/test/registries";
import { testHost } from "~/test/host";
import { nativeOwner } from "@opencop/contributions/containment";
import { testRuntime } from "~/test/host";
import type { InteractionRuntime } from "~/features/map/interaction-runtime/contract";

/** The runtime this test runs on: its own, fresh per test. */
let rt: InteractionRuntime;
beforeEach(() => {
    rt = testRuntime();
});

installInteractionRuntimeHarness();

const FIXTURE_OWNER = pluginOwner("fixture.symbology");

const symbolToolFixture: ToolDescriptor = {
    id: "fixtureSymbol",
    produces: { store: ELEMENT_STORE_ID, type: "symbol" },
    draw: {
        grammar: createPointGrammar({
            create: (cursor) => Symbol.create({ position: cursor, sidc: "10031000001211000000" }),
        }),
    },
};

function editedDescriptorId(): string | null | undefined {
    const session = getInteractionState(rt).session;
    return session.kind === "edit" ? session.descriptorId : undefined;
}

describe("startEdit — which tool edits an element", () => {
    let unconfigure: () => void;
    let unregister: () => void;

    beforeEach(() => {
        unconfigure = attachHost(rt, fakeDeps().host);
        const disposeTool = registerTool(symbolToolFixture);
        const disposeMapper = registerElementMapper(FIXTURE_OWNER, {
            type: "symbol",
            map: () => [],
        });
        const disposeMedia = testHost().natives.install(
            [{ id: "opencop.media-icons", install: installMediaIcons }],
            (id) => testHost().contextFor(nativeOwner(id)),
        );
        const disposeTypes = ownElementTypes({
            symbol: "opencop.mil-symbols",
            point: "opencop.shapes",
        });
        unregister = () => {
            disposeTypes();
            disposeMedia();
            disposeMapper();
            disposeTool();
        };
    });

    afterEach(() => {
        cancel(rt);
        unregister();
        unconfigure();
    });

    it("gives a symbol the tool that edits symbols", () => {
        startEdit(rt, Symbol.create({ position: [0, 0], sidc: "10031000001211000000" }), false);
        expect(editedDescriptorId()).toBe("fixtureSymbol");
    });

    it("gives a media icon the generic edit, not the symbol tool", () => {
        const mediaIcon = MediaIcon.create({
            position: [0, 0],
            href: "opencop:url:/v1/layers/abc/media/def#32x32",
        });
        startEdit(rt, mediaIcon, false);
        expect(editedDescriptorId()).toBeNull();
    });

    it("gives an element whose type no tool produces the generic edit", () => {
        startEdit(rt, Point.create({ position: [0, 0] }), false);
        expect(editedDescriptorId()).toBeNull();
    });

    it("refuses an element whose type no owner holds: no edit session starts", () => {
        const line = Line.create({ positions: [0, 0, 1, 1] });

        const result = startEdit(rt, line, false);

        expect(result.ok).toBe(false);
        expect(getInteractionState(rt).session.kind).toBe("idle");
    });
});
