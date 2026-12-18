// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { act, screen, waitFor } from "@testing-library/react";
import { createTestHost } from "@opencop/plugin-sdk/testing";
import milSymbolsPlugin from "../plugin";
import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SIDC } from "../core";
import { SIDCInput, type SIDCInputProps } from "@opencop/mil-std-core/editor";
import { EditorKit } from "./EditorKit";
import {
    createMilSymbolsStores,
    MilSymbolsProvider,
    type MilSymbolsStores,
} from "./MilSymbolsContext";
import { SidcProvider } from "./SidcContext";

// Real validators: they are pure library lookups, no DOM or canvas.
const UNIT_SIDC = "11031000001211000000"; // friendly infantry
const ALT_UNIT_SIDC = "11031000001205000000"; // friendly armor
const ACTION_POINT_SIDC = "11032500001301000000";
const LINE_OF_CONTACT_SIDC = "11032500001402000000";
const UNKNOWN_SIDC = "00000000000000000000";

describe("SIDCInput", () => {
    const mockSetSidc = vi.fn();

    let stores: MilSymbolsStores;

    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        stores = createMilSymbolsStores();
    });

    function renderSIDCInput(sidc: string, props: Partial<SIDCInputProps> = {}) {
        return createTestHost({ plugin: milSymbolsPlugin }).render(
            <SidcProvider defaultValue={SIDC.fromString(sidc)} onChange={mockSetSidc}>
                <MilSymbolsProvider stores={stores}>
                    <EditorKit>
                        <SIDCInput {...props} />
                    </EditorKit>
                </MilSymbolsProvider>
            </SidcProvider>,
        );
    }

    function replaceValue(value: string) {
        const input = screen.getByRole("textbox");
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: "" } });
        fireEvent.change(input, { target: { value } });
        return input as HTMLInputElement;
    }

    describe("Basic functionality", () => {
        it("renders with initial SIDC value", () => {
            renderSIDCInput(UNIT_SIDC);

            expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe(UNIT_SIDC);
        });

        it("allows only numeric input up to 20 characters", async () => {
            renderSIDCInput(UNIT_SIDC);

            const input = replaceValue("abc123def456");

            expect(input.value).toBe("123456");
        });

        it("pads input with zeros on blur for valid SIDC", async () => {
            renderSIDCInput(UNIT_SIDC);

            replaceValue("1103100000121100");
            fireEvent.blur(screen.getByRole("textbox"));

            await waitFor(() => {
                expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe(UNIT_SIDC);
            });
        });

        it("reverts to last valid SIDC on Escape key", async () => {
            renderSIDCInput(UNIT_SIDC);

            replaceValue("99999");
            fireEvent.keyDown(screen.getByRole("textbox"), { key: "Escape" });

            expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe(UNIT_SIDC);
        });

        it("validates and applies SIDC on Enter key", async () => {
            renderSIDCInput(UNIT_SIDC);

            replaceValue("11031000001205");
            fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });

            await waitFor(() => {
                expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe(ALT_UNIT_SIDC);
            });
        });
    });

    describe("Symbol Editor capability", () => {
        it("accepts a single-point control measure", async () => {
            renderSIDCInput(UNIT_SIDC);

            replaceValue(ACTION_POINT_SIDC);
            fireEvent.blur(screen.getByRole("textbox"));

            await waitFor(() => {
                expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe(
                    ACTION_POINT_SIDC,
                );
            });
            expect(screen.queryByText("Symbol not found")).toBeNull();
        });

        it("reports a multipoint graphic as not found, without naming another editor", async () => {
            renderSIDCInput(UNIT_SIDC);

            replaceValue(LINE_OF_CONTACT_SIDC);
            fireEvent.blur(screen.getByRole("textbox"));

            expect(await screen.findByText("Symbol not found")).not.toBeNull();
            expect(screen.queryByText(/editor/i)).toBeNull();
        });
    });

    describe("Validation errors", () => {
        it("shows not found for an unknown SIDC", async () => {
            renderSIDCInput(UNIT_SIDC);

            replaceValue(UNKNOWN_SIDC);
            fireEvent.blur(screen.getByRole("textbox"));

            expect(await screen.findByText("Symbol not found")).not.toBeNull();
        });

        it("preserves the local draft while focused", async () => {
            renderSIDCInput(UNIT_SIDC);

            const input = replaceValue("99999");

            expect(input.value).toBe("99999");
            expect(screen.queryByText("Symbol not found")).toBeNull();
        });

        it("clears an existing error once the user starts typing again", async () => {
            renderSIDCInput(UNIT_SIDC);

            replaceValue(UNKNOWN_SIDC);
            fireEvent.blur(screen.getByRole("textbox"));
            expect(await screen.findByText("Symbol not found")).not.toBeNull();

            const input = screen.getByRole("textbox");
            await act(async () => {
                fireEvent.focus(input);
                fireEvent.keyDown(input, { key: "1" });
            });

            expect(screen.queryByText("Symbol not found")).toBeNull();
        });
    });

    describe("Focus behavior", () => {
        it("preserves the local draft while focused even when the external SIDC changes", async () => {
            const { rerender } = renderSIDCInput(UNIT_SIDC);

            replaceValue("11031");

            rerender(
                <SidcProvider defaultValue={SIDC.fromString(ALT_UNIT_SIDC)} onChange={mockSetSidc}>
                    <MilSymbolsProvider stores={stores}>
                        <EditorKit>
                            <SIDCInput />
                        </EditorKit>
                    </MilSymbolsProvider>
                </SidcProvider>,
            );

            expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe("11031");
        });

        it("adopts external SIDC changes when not focused", async () => {
            const { rerender } = renderSIDCInput(UNIT_SIDC);

            rerender(
                <SidcProvider defaultValue={SIDC.fromString(ALT_UNIT_SIDC)} onChange={mockSetSidc}>
                    <MilSymbolsProvider stores={stores}>
                        <EditorKit>
                            <SIDCInput />
                        </EditorKit>
                    </MilSymbolsProvider>
                </SidcProvider>,
            );

            await waitFor(() => {
                expect((screen.getByRole("textbox") as HTMLInputElement).value).toBe(ALT_UNIT_SIDC);
            });
        });
    });
});
