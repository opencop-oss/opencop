// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expectTypeOf, it } from "vitest";
import type { PluginInstallContext } from "@opencop/contributions/plugin";
import { installLassoSelection } from "./install-lasso-selection";

describe("opencop.lasso graduates", () => {
    it("declares the plugin context as what its install uses", () => {
        expectTypeOf(installLassoSelection).toExtend<(ctx: PluginInstallContext) => unknown>();
    });
});
