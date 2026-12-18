// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// The product version's form, shared by every reader of the version written in JavaScript.

/**
 * A product version: `X.Y.Z` or `X.Y.Z-<prerelease>` (the development version is `X.Y.0-dev`).
 * The captures are major, minor and patch. `scripts/derive-app-version.sh` cannot import it and
 * keeps its own copy, which `scripts/app-version.test.mjs` holds to this one.
 */
export const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/;
