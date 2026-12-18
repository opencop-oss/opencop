// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { act, renderHook } from "@testing-library/react";
import type { PropsWithChildren } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ObjectGroup, ObjectGroupsState } from "../object-group.util";
import { db } from "../sources/LocalSource";
import { IngestProvider } from "./IngestContext";
import {
    useObjectGroupActions,
    useObjectGroups,
    useObjectGroupsOf,
} from "./use-object-groups.hook";
import { createTestElementTypes } from "../test-support/element-types";

function Wrapper({ children }: PropsWithChildren) {
    return <IngestProvider elementTypes={createTestElementTypes()}>{children}</IngestProvider>;
}

function group(key: string): ObjectGroup {
    return {
        id: `id-${key}`,
        key,
        name: key,
        locked: false,
        retired: false,
        members: new Set(["obj-1"]),
    };
}

function state(revision: number, ...keys: string[]): ObjectGroupsState {
    return { revision, groups: keys.map(group) };
}

describe("useObjectGroups", () => {
    beforeEach(() => {
        const toArray = vi.fn().mockResolvedValue([]);
        const equals = vi.fn().mockReturnValue({ toArray });
        vi.spyOn(db.elements, "where").mockReturnValue({ equals } as never);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("is waiting, with no groups, until the source's snapshot arrives", () => {
        const { result } = renderHook(
            () => ({ groups: useObjectGroups("source-1"), actions: useObjectGroupActions() }),
            { wrapper: Wrapper },
        );
        expect(result.current.groups).toEqual({ status: "waiting", groups: [] });

        act(() => {
            result.current.actions.replace("source-1", state(1, "a", "b"));
        });

        expect(result.current.groups.status).toBe("live");
        expect(result.current.groups.groups.map((g) => g.key)).toEqual(["a", "b"]);
    });

    it("is live with no groups for the empty snapshot of a source with none", () => {
        const { result } = renderHook(
            () => ({ groups: useObjectGroups("source-1"), actions: useObjectGroupActions() }),
            { wrapper: Wrapper },
        );

        act(() => {
            result.current.actions.replace("source-1", state(0));
        });

        expect(result.current.groups).toEqual({ status: "live", groups: [] });
    });

    it("shows a snapshot that arrived before the view mounted", () => {
        const { result: writer, rerender } = renderHook(
            ({ mounted }: { mounted: boolean }) => ({
                actions: useObjectGroupActions(),
                groups: useObjectGroups(mounted ? "source-1" : "elsewhere"),
            }),
            { wrapper: Wrapper, initialProps: { mounted: false } },
        );
        act(() => {
            writer.current.actions.replace("source-1", state(5, "a"));
        });

        rerender({ mounted: true });

        expect(writer.current.groups.status).toBe("live");
        expect(writer.current.groups.groups.map((g) => g.key)).toEqual(["a"]);
    });

    it("keeps the same value when another source's groups change", () => {
        const { result } = renderHook(
            () => ({ groups: useObjectGroups("source-1"), actions: useObjectGroupActions() }),
            { wrapper: Wrapper },
        );
        act(() => {
            result.current.actions.replace("source-1", state(1, "a"));
        });
        const before = result.current.groups;

        act(() => {
            result.current.actions.replace("source-2", state(1, "x"));
        });

        expect(result.current.groups).toBe(before);
    });

    it("replaces the groups when the same source's snapshot is replaced", () => {
        const { result } = renderHook(
            () => ({ groups: useObjectGroups("source-1"), actions: useObjectGroupActions() }),
            { wrapper: Wrapper },
        );
        act(() => {
            result.current.actions.replace("source-1", state(1, "a"));
        });
        const before = result.current.groups;

        act(() => {
            result.current.actions.replace("source-1", state(2, "b"));
        });

        expect(result.current.groups).not.toBe(before);
        expect(result.current.groups.groups.map((g) => g.key)).toEqual(["b"]);
    });

    describe("following changes", () => {
        function mounted() {
            let renders = 0;
            const view = renderHook(
                () => {
                    renders += 1;
                    return {
                        groups: useObjectGroups("source-1"),
                        actions: useObjectGroupActions(),
                    };
                },
                { wrapper: Wrapper },
            );
            act(() => {
                view.result.current.actions.replace("source-1", state(1, "a", "b"));
            });
            return { ...view, renders: () => renders };
        }

        it("gives the subscriber the changed groups and leaves an untouched group's object as it was", () => {
            const { result } = mounted();
            const [untouched] = result.current.groups.groups;

            act(() => {
                result.current.actions.apply("source-1", {
                    kind: "changes",
                    revision: 2,
                    operations: [{ kind: "joined", key: "b", objectId: "obj-2" }],
                });
            });

            const [a, b] = result.current.groups.groups;
            expect(a).toBe(untouched);
            expect([...b.members]).toEqual(["obj-1", "obj-2"]);
        });

        it("renders once for a frame that changes a group, however many operations it holds", () => {
            const { result, renders } = mounted();
            const before = renders();

            act(() => {
                result.current.actions.apply("source-1", {
                    kind: "changes",
                    revision: 2,
                    operations: [
                        { kind: "joined", key: "a", objectId: "obj-2" },
                        { kind: "joined", key: "a", objectId: "obj-3" },
                        { kind: "emptied", key: "b" },
                    ],
                });
            });

            expect(renders()).toBe(before + 1);
        });

        it("does not render again for a frame that changes no group", () => {
            const { result, renders } = mounted();
            const before = renders();
            const groups = result.current.groups;

            act(() => {
                result.current.actions.apply("source-1", {
                    kind: "changes",
                    revision: 2,
                    operations: [],
                });
                result.current.actions.apply("source-1", {
                    kind: "changes",
                    revision: 3,
                    operations: [{ kind: "joined", key: "ghost", objectId: "obj-9" }],
                });
            });

            expect(renders()).toBe(before);
            expect(result.current.groups).toBe(groups);
        });

        it("reads refreshing with the same groups, in one render, while a snapshot is awaited, then shows the snapshot in one render", () => {
            const { result, renders } = mounted();
            const groups = result.current.groups.groups;
            const before = renders();

            act(() => {
                result.current.actions.awaitSnapshot("source-1");
                result.current.actions.apply("source-1", {
                    kind: "changes",
                    revision: 2,
                    operations: [{ kind: "joined", key: "a", objectId: "obj-2" }],
                });
            });

            expect(renders()).toBe(before + 1);
            expect(result.current.groups.status).toBe("refreshing");
            expect(result.current.groups.groups).toBe(groups);

            act(() => {
                result.current.actions.replace("source-1", state(7, "c"));
            });

            expect(renders()).toBe(before + 2);
            expect(result.current.groups.status).toBe("live");
            expect(result.current.groups.groups.map((g) => g.key)).toEqual(["c"]);
        });

        it("does not render again for another source's change", () => {
            const { result, renders } = mounted();
            act(() => {
                result.current.actions.replace("source-2", state(1, "x"));
            });
            const before = renders();

            act(() => {
                result.current.actions.apply("source-2", {
                    kind: "changes",
                    revision: 2,
                    operations: [{ kind: "joined", key: "x", objectId: "obj-2" }],
                });
            });

            expect(renders()).toBe(before);
        });
    });
});

describe("useObjectGroups status", () => {
    beforeEach(() => {
        const toArray = vi.fn().mockResolvedValue([]);
        const equals = vi.fn().mockReturnValue({ toArray });
        vi.spyOn(db.elements, "where").mockReturnValue({ equals } as never);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    function mounted() {
        let renders = 0;
        const view = renderHook(
            () => {
                renders += 1;
                return {
                    groups: useObjectGroups("source-1"),
                    actions: useObjectGroupActions(),
                };
            },
            { wrapper: Wrapper },
        );
        act(() => {
            view.result.current.actions.replace("source-1", state(1, "a", "b"));
        });
        return { ...view, renders: () => renders };
    }

    it("reads failed with the groups it held, in one render", () => {
        const { result, renders } = mounted();
        const groups = result.current.groups.groups;
        const before = renders();

        act(() => {
            result.current.actions.markFailed("source-1");
        });

        expect(renders()).toBe(before + 1);
        expect(result.current.groups.status).toBe("failed");
        expect(result.current.groups.groups).toBe(groups);
    });

    it("reads denied with no groups, in one render", () => {
        const { result, renders } = mounted();
        const before = renders();

        act(() => {
            result.current.actions.markDenied("source-1");
        });

        expect(renders()).toBe(before + 1);
        expect(result.current.groups).toEqual({ status: "denied", groups: [] });
    });

    it("stays denied, and does not render, when the SUBSCRIBE a reconnect restores is announced", () => {
        const { result, renders } = mounted();
        act(() => {
            result.current.actions.markDenied("source-1");
        });
        const denied = result.current.groups;
        const before = renders();

        act(() => {
            result.current.actions.awaitSnapshot("source-1");
        });

        expect(renders()).toBe(before);
        expect(result.current.groups).toBe(denied);
    });

    it("goes from failed to refreshing on a SUBSCRIBE after the failure and to live on its snapshot", () => {
        const { result } = mounted();
        act(() => {
            result.current.actions.markFailed("source-1");
        });
        expect(result.current.groups.status).toBe("failed");

        act(() => {
            result.current.actions.awaitSnapshot("source-1");
        });
        expect(result.current.groups.status).toBe("refreshing");

        act(() => {
            result.current.actions.replace("source-1", state(4, "c"));
        });
        expect(result.current.groups.status).toBe("live");
        expect(result.current.groups.groups.map((g) => g.key)).toEqual(["c"]);
    });

    it("does not render again for another source's failure or refresh", () => {
        const { result, renders } = mounted();
        const before = renders();
        const view = result.current.groups;

        act(() => {
            result.current.actions.markFailed("source-2");
            result.current.actions.markDenied("source-3");
            result.current.actions.replace("source-4", state(1, "x"));
            result.current.actions.awaitSnapshot("source-4");
        });

        expect(renders()).toBe(before);
        expect(result.current.groups).toBe(view);
    });
});

describe("useObjectGroupActions", () => {
    it("returns the same handle on every render", () => {
        const { result, rerender } = renderHook(() => useObjectGroupActions(), {
            wrapper: Wrapper,
        });
        const first = result.current;

        rerender();

        expect(result.current).toBe(first);
    });
});

describe("useObjectGroupsOf", () => {
    beforeEach(() => {
        const toArray = vi.fn().mockResolvedValue([]);
        const equals = vi.fn().mockReturnValue({ toArray });
        vi.spyOn(db.elements, "where").mockReturnValue({ equals } as never);
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    const ids = ["s1", "s2", "s3"];
    const render = () =>
        renderHook(() => ({ groups: useObjectGroupsOf(ids), actions: useObjectGroupActions() }), {
            wrapper: Wrapper,
        });

    it("lists only the listed sources that hold groups, with their groups", () => {
        const { result } = render();
        expect(result.current.groups.size).toBe(0);

        act(() => {
            result.current.actions.replace("s1", state(1, "a", "b"));
            result.current.actions.replace("s2", state(1));
            result.current.actions.replace("unlisted", state(1, "z"));
        });

        expect([...result.current.groups.keys()]).toEqual(["s1"]);
        expect(result.current.groups.get("s1")?.map((g) => g.key)).toEqual(["a", "b"]);
    });

    it("follows a listed source's changes, and a source that did not change keeps its groups", () => {
        const { result } = render();
        act(() => result.current.actions.replace("s1", state(1, "a")));
        const first = result.current.groups;

        act(() => result.current.actions.replace("s3", state(1, "c")));

        expect(result.current.groups).not.toBe(first);
        expect(result.current.groups.get("s1")).toBe(first.get("s1"));
        expect([...result.current.groups.keys()]).toEqual(["s1", "s3"]);

        act(() => result.current.actions.replace("s1", state(2)));
        expect([...result.current.groups.keys()]).toEqual(["s3"]);
    });

    it("does not render again for a notification that changes nothing the caller reads", () => {
        let renders = 0;
        const { result } = renderHook(
            () => {
                renders += 1;
                return { groups: useObjectGroupsOf(ids), actions: useObjectGroupActions() };
            },
            { wrapper: Wrapper },
        );
        act(() => result.current.actions.replace("s1", state(1, "a")));
        const before = renders;

        act(() => result.current.actions.replace("other", state(1, "x"))); // another source's groups
        act(() => result.current.actions.markFailed("other")); // another source's status
        act(() => result.current.actions.awaitSnapshot("s1")); // a listed source's status only

        expect(renders).toBe(before);
    });

    it("does not render again for any notification when no source is listed", () => {
        let renders = 0;
        const none: string[] = [];
        const { result } = renderHook(
            () => {
                renders += 1;
                return { groups: useObjectGroupsOf(none), actions: useObjectGroupActions() };
            },
            { wrapper: Wrapper },
        );
        const before = renders;

        act(() => result.current.actions.replace("s1", state(1, "a")));
        act(() => result.current.actions.markDenied("s2"));

        expect(renders).toBe(before);
    });

    it("keeps the same map for an equal list of sources passed as a new array", () => {
        const { result, rerender } = renderHook(
            ({ list }: { list: string[] }) => useObjectGroupsOf(list),
            { wrapper: Wrapper, initialProps: { list: ["s1"] } },
        );
        const first = result.current;

        rerender({ list: ["s1"] });
        expect(result.current).toBe(first);

        rerender({ list: ["s1", "s2"] });
        expect(result.current).not.toBe(first);
    });
});
