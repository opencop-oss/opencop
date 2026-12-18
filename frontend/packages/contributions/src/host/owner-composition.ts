// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

import { NATIVE_OWNER_IDS } from "../validation/index.ts";
import type { HostOptions } from "./host.ts";

/**
 * How this product's host composes its owners: the owner precedence (native subjects in
 * the composition root's order; an owner it does not list, such as a plugin, ranks after
 * them by id) and which native subject registers each legacy element type name it owns
 * (`LEGACY_TYPE_NAMES` in `@opencop/elements`). The app's host and every test host spread
 * it into `createHost`, so a test ranks owners and assigns legacy names exactly as the app
 * does.
 *
 * It names native owners only, which is product knowledge a generic host package would
 * rather not hold. It lives here, in one place, because the plugin SDK's test hosts must
 * compose the same host and may not import the app. A plugin claims the legacy names it
 * registers in its own manifest (`legacyTypes`), so no host file names a plugin. The legacy
 * names are wire and storage data that predate owner-scoped types, so the set is closed: a
 * new type is `<ownerId>:<name>` and needs no entry.
 */
export const OWNER_COMPOSITION = {
    ownerPrecedence: () => NATIVE_OWNER_IDS,
    legacyTypeOwners: {
        point: "opencop.shapes",
        line: "opencop.shapes",
        arrow: "opencop.shapes",
        angle: "opencop.shapes",
        polygon: "opencop.shapes",
        circle: "opencop.shapes",
        ellipse: "opencop.shapes",
        rectangle: "opencop.shapes",
        "media-icon": "opencop.media-icons",
    },
} as const satisfies Pick<HostOptions, "ownerPrecedence" | "legacyTypeOwners">;
