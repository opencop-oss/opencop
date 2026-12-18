// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

/**
 * `opencop-plugin check` — checks a built plugin against the OpenCOP release it is built for,
 * from the plugin's own folder (its `package.json`, `package-lock.json` and built `dist/`):
 *
 * - `package.json` names the plugin (`opencop.plugin.id`), the release
 *   (`peerDependencies["@opencop/contributions"]`) and an entry file inside the folder
 *   (`exports["."]`), by the rules the plugin index applies before it loads the plugin;
 * - `package.json` and every file in `dist/` are readable by all users, as the web server needs;
 * - every `@opencop/*` package was installed from the release's tarballs, not by name;
 * - every provided package the bundle imports is a peer dependency at the release's version, and
 *   none is a dependency (a dependency would be a second copy);
 * - every bare import left in `dist/` is a module the release provides; anything else must be
 *   bundled, or the browser refuses the plugin when its import map cannot resolve it.
 *
 * The checks are `./check.ts`. Plain Node runs the built file, so it imports only Node and this
 * package.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPlugin } from "./check.ts";

if (process.argv[2] !== "check") {
    console.error("usage: opencop-plugin check   (from the plugin's folder, after its build)");
    process.exit(2);
}

const here = dirname(fileURLToPath(import.meta.url));
const provided = JSON.parse(readFileSync(join(here, "..", "provided.json"), "utf8")) as string[];
const { problems, name, imported, release } = checkPlugin(process.cwd(), provided);

if (problems.length > 0) {
    console.error(`✗ ${name}: ${problems.length} problem(s)`);
    for (const problem of problems) console.error(`    ${problem}`);
    process.exit(1);
}
console.log(`✓ ${name}: ${imported.size} provided import(s), built for OpenCOP ${release}`);
