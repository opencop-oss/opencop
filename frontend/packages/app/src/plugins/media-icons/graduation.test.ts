// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expectTypeOf, it } from "vitest";
import type { PluginInstallContext } from "@opencop/contributions/plugin";
import { installMediaIcons } from "./install-media-icons";

describe("opencop.media-icons graduates", () => {
    it("declares the plugin context as what its install uses", () => {
        expectTypeOf(installMediaIcons).toExtend<(ctx: PluginInstallContext) => unknown>();
    });
});
