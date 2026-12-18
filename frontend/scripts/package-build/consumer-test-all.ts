// Copyright 2026 NexTech Solutions LLC
// SPDX-License-Identifier: Apache-2.0

// Builds every plugin in this tree the way docs/public/plugins/README.md tells an outside author
// to: consumer-test.sh on each plugin folder the image build finds (`pluginFolders`), against the
// tarballs in dist/packages/tarballs, in one new folder outside the repository
// (`$TMPDIR/opencop-consumer-*`, printed, and kept so a failed build can be read). A plugin needs
// no entry here; a tree without a folder (the public tree without a private plugin) skips it.
// Each plugin's packed tarball is copied to dist/consumer/<folder>/, where
// scripts/package-build/collect-artifacts.ts takes it.
//
//   node scripts/package-build/consumer-test-all.ts
//
// Stops at the first plugin that fails, with its exit status.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pluginFolders } from "../plugin-build/plugin-folders.ts";

const root = path.resolve(import.meta.dirname, "../..");
const work = mkdtempSync(path.join(os.tmpdir(), "opencop-consumer-"));
console.log(`consumer-test: building outside the repository in ${work}`);

for (const { dir } of pluginFolders()) {
    const { status } = spawnSync(
        "bash",
        ["scripts/package-build/consumer-test.sh", dir, "dist/packages/tarballs", work],
        { cwd: root, stdio: "inherit" },
    );
    if (status !== 0) process.exit(status ?? 1);
    const out = path.join(root, "dist/consumer", dir);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    for (const file of readdirSync(path.join(work, dir)).filter((name) => name.endsWith(".tgz")))
        copyFileSync(path.join(work, dir, file), path.join(out, file));
}
