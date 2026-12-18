// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expectTypeOf, it } from "vitest";
import type { PluginInstallContext } from "@opencop/contributions/plugin";
import { installShapes } from "./install-shapes";

describe("opencop.shapes graduates", () => {
    it("declares the plugin context as what its install uses", () => {
        expectTypeOf(installShapes).toExtend<(ctx: PluginInstallContext) => unknown>();
    });
});
