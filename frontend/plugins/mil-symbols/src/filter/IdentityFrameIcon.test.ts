// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { describe, expectTypeOf, it } from "vitest";
import type { StandardIdentityFrame } from "../core";
import type { AffiliationFrame } from "@opencop/ui";

/**
 * This plugin's core names a frame per standard identity, and `@opencop/ui` draws it.
 * Neither package imports the other, so each declares the shape names; this pins the two
 * unions to each other. Checked by `npm run typecheck`.
 */
describe("IdentityFrameIcon", () => {
    it("draws exactly the frames the core names", () => {
        expectTypeOf<StandardIdentityFrame>().toEqualTypeOf<AffiliationFrame>();
    });
});
