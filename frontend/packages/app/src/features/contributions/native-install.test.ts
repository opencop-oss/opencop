// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Logger from "js-logger";
import type { ContributionContext, ElementMapper } from "@opencop/contributions";
import {
    createFeatureAvailability,
    createInMemoryHostServices,
    whileAvailableOn,
    type NativeSubject,
    type Registrations,
} from "@opencop/contributions/host";
import { nativeOwner } from "./contribution-guard";
import { testHost } from "~/test/host";

/**
 * The native install transaction against fake sinks: what each subject leaves in
 * the "registries", what it is recorded as, and what a refusal costs. The real
 * root and registries are covered by `install-built-in-subjects.test.ts`.
 */

const REFUSED = "refused-type";

/** What the fake registries hold, as `<subject>/<type>`. */
let registered: string[] = [];
/** How many times a fake registry disposer has run. */
let disposals = 0;
/** The fake host's backend features, every one off until a test sets it. */
let features = createFeatureAvailability();

function contextFor(subjectId: string): ContributionContext {
    const add = (entry: string) => {
        registered.push(entry);
        return () => {
            disposals++;
            registered = registered.filter((e) => e !== entry);
        };
    };
    const registrations: Registrations = {
        registerTool: (tool) => add(`${subjectId}/tool:${tool.id}`),
        registerToolbarItem: (item) => add(`${subjectId}/toolbar-item:${item.id}`),
        registerElementType: () => () => undefined,
        registerElementMapper: (mapper) => {
            if (mapper.type === REFUSED) throw new Error(`mapper "${REFUSED}" refused`);
            return add(`${subjectId}/mapper:${mapper.type}`);
        },
        registerPickResponse: (id) => add(`${subjectId}/pick:${id}`),
        registerDetailsHeader: () => add(`${subjectId}/details-header`),
        registerDetailsCoordinateRow: (row) => add(`${subjectId}/details-coordinate-row:${row.id}`),
        registerDetailsEditForm: (form) => add(`${subjectId}/details-edit-form:${form.id}`),
        registerDetailsInfoSection: (section) =>
            add(`${subjectId}/details-info-section:${section.id}`),
        registerFilterField: (field) => add(`${subjectId}/filter-field:${field.id}`),
        registerPipeline: (pipeline) => add(`${subjectId}/pipeline:${pipeline.id}`),
        registerBackgroundService: (service) =>
            add(`${subjectId}/background-service:${service.id}`),
        registerPanel: (panel) => add(`${subjectId}/panel:${panel.id}`),
        panels: { open: () => undefined },
        queryClient: new QueryClient(),
        host: createInMemoryHostServices(),
        onSelectionAct: () => add(`${subjectId}/selection-act`),
        registerDataSourceSection: (section) =>
            add(`${subjectId}/data-source-section:${section.id}`),
        registerContextMenuItem: (item) => add(`${subjectId}/context-menu:${item.id}`),
        registerTranslations: (bundle) => add(`${subjectId}/translations:${bundle.namespace}`),
    };
    return {
        ...registrations,
        whileAvailable: whileAvailableOn(
            registrations,
            features,
            { reportContributionFailure: () => undefined },
            nativeOwner(subjectId),
        ),
    };
}

const mapper = (type: string): ElementMapper => ({ type, map: () => [] });

const subject = (id: string, install: NativeSubject["install"]): NativeSubject => ({ id, install });

const registersTwo = (id: string, second = "b") =>
    subject(id, (ctx) => {
        ctx.registerElementMapper(mapper("a"));
        ctx.registerElementMapper(mapper(second));
    });

const disposers: Array<() => void> = [];
const install = (subjects: readonly NativeSubject[]) => {
    const dispose = testHost().natives.install(subjects, contextFor);
    disposers.push(dispose);
    return dispose;
};

beforeEach(() => {
    registered = [];
    disposals = 0;
    features = createFeatureAvailability();
    vi.spyOn(Logger.get("plugins"), "error").mockImplementation(() => undefined);
});

afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    vi.restoreAllMocks();
});

describe("installNativeSubjects", () => {
    /** A subject that registers mapper `a`, then mappers `b` and `gated` while feature `f` is on. */
    const gatedSubject = (id: string, gatedType = "gated") =>
        subject(id, (ctx) => {
            ctx.registerElementMapper(mapper("a"));
            ctx.whileAvailable("f", (gated) => {
                gated.registerElementMapper(mapper("b"));
                gated.registerElementMapper(mapper(gatedType));
            });
        });

    it("holds a gated registration while its feature is on, and removes it when it turns off", () => {
        install([gatedSubject("opencop.gated")]);
        expect(registered).toEqual(["opencop.gated/mapper:a"]);

        features.set("f", true);
        expect(registered).toEqual([
            "opencop.gated/mapper:a",
            "opencop.gated/mapper:b",
            "opencop.gated/mapper:gated",
        ]);

        features.set("f", false);
        expect(registered).toEqual(["opencop.gated/mapper:a"]);
        expect(testHost().natives.getRecords()).toEqual([
            { id: "opencop.gated", status: "active" },
        ]);
    });

    it.each([
        ["turns on after install", false],
        ["is on at install", true],
    ])(
        "fails a subject refused inside its gate when the feature %s: it leaves nothing",
        (_, onAtInstall) => {
            if (onAtInstall) features.set("f", true);
            install([gatedSubject("opencop.broken", REFUSED), registersTwo("opencop.next")]);
            if (!onAtInstall) features.set("f", true);

            expect(registered).toEqual(["opencop.next/mapper:a", "opencop.next/mapper:b"]);
            expect(testHost().natives.getRecords()[0]).toMatchObject({
                id: "opencop.broken",
                status: "failed",
            });

            features.set("f", false);
            features.set("f", true);
            expect(registered).toEqual(["opencop.next/mapper:a", "opencop.next/mapper:b"]);
        },
    );

    it("fails a subject whose gated install throws on a later turn on, and leaves nothing", () => {
        install([
            subject("opencop.throws", (ctx) => {
                ctx.registerElementMapper(mapper("a"));
                ctx.whileAvailable("f", (gated) => {
                    gated.registerElementMapper(mapper("b"));
                    throw new Error("boom");
                });
            }),
        ]);

        features.set("f", true);

        expect(registered).toEqual([]);
        expect(testHost().natives.getRecords()).toEqual([
            {
                id: "opencop.throws",
                status: "failed",
                error: 'subject threw as feature "f" turned on: Error: boom',
            },
        ]);
    });

    it("installs every subject and records each active", () => {
        install([registersTwo("opencop.one"), registersTwo("opencop.two")]);

        expect(registered).toEqual([
            "opencop.one/mapper:a",
            "opencop.one/mapper:b",
            "opencop.two/mapper:a",
            "opencop.two/mapper:b",
        ]);
        expect(testHost().natives.getRecords()).toEqual([
            { id: "opencop.one", status: "active" },
            { id: "opencop.two", status: "active" },
        ]);
    });

    it("fails a subject refused on its second registration: it leaves nothing, the next installs", () => {
        install([registersTwo("opencop.broken", REFUSED), registersTwo("opencop.next")]);

        expect(registered).toEqual(["opencop.next/mapper:a", "opencop.next/mapper:b"]);
        expect(testHost().natives.getRecords()).toEqual([
            {
                id: "opencop.broken",
                status: "failed",
                error: `Error: mapper "${REFUSED}" refused`,
            },
            { id: "opencop.next", status: "active" },
        ]);
    });

    it("fails a subject whose install throws, and logs it once, attributed to the subject", () => {
        install([
            subject("opencop.throws", (ctx) => {
                ctx.registerElementMapper(mapper("a"));
                throw new Error("boom");
            }),
        ]);

        expect(registered).toEqual([]);
        expect(testHost().natives.getRecords()).toEqual([
            {
                id: "opencop.throws",
                status: "failed",
                error: "subject threw during install: Error: boom",
            },
        ]);
        expect(Logger.get("plugins").error).toHaveBeenCalledTimes(1);
        expect(vi.mocked(Logger.get("plugins").error).mock.calls[0]?.[0]).toContain(
            '"opencop.throws"',
        );
    });

    it("runs the disposer a failed subject returns at once, since nothing will journal it", () => {
        const sideEffect = vi.fn();
        install([
            subject("opencop.swallows", (ctx) => {
                try {
                    ctx.registerElementMapper(mapper(REFUSED));
                } catch {
                    // A subject that catches its own refusal still fails.
                }
                return sideEffect;
            }),
        ]);

        expect(sideEffect).toHaveBeenCalledTimes(1);
        expect(testHost().natives.getRecords()[0]?.status).toBe("failed");
    });

    describe("after install returns", () => {
        function lateSubject(id: string) {
            let later: ((type: string) => () => void) | undefined;
            const s = subject(id, (ctx) => {
                ctx.registerElementMapper(mapper("a"));
                later = (type) => ctx.registerElementMapper(mapper(type));
            });
            return { subject: s, later: (type: string) => later!(type) };
        }

        it("refuses a late registration: nothing registers, and the subject stays active", () => {
            const late = lateSubject("opencop.late");
            install([late.subject]);

            expect(() => late.later("b")).not.toThrow();
            expect(registered).toEqual(["opencop.late/mapper:a"]);
            expect(testHost().natives.getRecords()[0]).toMatchObject({
                id: "opencop.late",
                status: "active",
            });
        });
    });

    it("does not re-run a disposer the subject already ran itself", () => {
        let undo: (() => void) | undefined;
        const dispose = install([
            subject("opencop.own", (ctx) => {
                undo = ctx.registerElementMapper(mapper("a"));
            }),
        ]);

        undo!();
        undo!();
        dispose();
        expect(disposals).toBe(1);
        expect(registered).toEqual([]);
    });

    it("disposes subjects in reverse, journals the returned disposer, and clears the records", () => {
        const order: string[] = [];
        const dispose = install([
            subject("opencop.one", () => () => order.push("one")),
            subject("opencop.two", () => () => order.push("two")),
        ]);

        dispose();
        expect(order).toEqual(["two", "one"]);
        expect(testHost().natives.getRecords()).toEqual([]);
    });

    it("installs again after dispose, with the same result", () => {
        const subjects = [registersTwo("opencop.one"), registersTwo("opencop.broken", REFUSED)];
        install(subjects)();
        expect(registered).toEqual([]);

        install(subjects);
        expect(registered).toEqual(["opencop.one/mapper:a", "opencop.one/mapper:b"]);
        expect(
            testHost()
                .natives.getRecords()
                .map(({ status }) => status),
        ).toEqual(["active", "failed"]);
    });
});
