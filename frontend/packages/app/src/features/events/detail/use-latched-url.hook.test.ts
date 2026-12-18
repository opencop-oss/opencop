// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { act, renderHook } from "~/test";
import { useLatchedUrl } from "./use-latched-url.hook";

describe("useLatchedUrl", () => {
    it("keeps the first URL when polling hands it a re-signed one", () => {
        const { result, rerender } = renderHook(({ url }) => useLatchedUrl(url), {
            initialProps: { url: "https://blob/clip.mp4?se=12:00" },
        });

        rerender({ url: "https://blob/clip.mp4?se=13:00" });

        expect(result.current[0]).toBe("https://blob/clip.mp4?se=12:00");
    });

    it("switches to the latest URL on refresh, resuming at the given time", () => {
        const { result, rerender } = renderHook(({ url }) => useLatchedUrl(url), {
            initialProps: { url: "https://blob/clip.mp4?se=12:00" },
        });
        rerender({ url: "https://blob/clip.mp4?se=13:00" });

        act(() => result.current[1](42.5));

        expect(result.current[0]).toBe("https://blob/clip.mp4?se=13:00#t=42.5");
    });

    it("refreshes without a fragment when there's no position to resume", () => {
        const { result, rerender } = renderHook(({ url }) => useLatchedUrl(url), {
            initialProps: { url: "https://blob/photo.jpg?se=10:10" },
        });
        rerender({ url: "https://blob/photo.jpg?se=10:15" });

        act(() => result.current[1]());

        expect(result.current[0]).toBe("https://blob/photo.jpg?se=10:15");
    });

    it("ignores refresh when there is no newer URL, so a failing link can't loop", () => {
        const { result } = renderHook(() => useLatchedUrl("https://blob/gone.mp4?se=12:00"));

        let switched = true;
        act(() => {
            switched = result.current[1](10);
        });

        expect(switched).toBe(false);
        expect(result.current[0]).toBe("https://blob/gone.mp4?se=12:00");
    });
});
