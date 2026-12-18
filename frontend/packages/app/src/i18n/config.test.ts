// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expect, it } from "vitest";
import { i18n } from "./config";

describe("the app's i18n instance", () => {
    // A default of more than one namespace would resolve a bare key from whichever of
    // them holds it, so the host's bare keys could silently read another owner's strings.
    it("resolves a bare key in the host's namespace only", () => {
        expect([i18n.options.defaultNS].flat()).toEqual(["translation"]);
        expect(i18n.exists("common:save")).toBe(true);
        expect(i18n.exists("save")).toBe(false);
    });

    // The instance starts empty; building the host applies the language once bundles are in.
    it("has resolved its language once the host's namespaces are registered", () => {
        expect(i18n.resolvedLanguage).toBe(i18n.language);
        expect(i18n.resolvedLanguage).toBeDefined();
    });
});
